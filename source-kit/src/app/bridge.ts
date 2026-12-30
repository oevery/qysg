import type { SearchType, TransportOptions, TransportResponse } from '../types/index.ts'
import type { AppCall } from './feedback.ts'
import type { NativeDebugType } from './protocol.ts'
import { percentEncode, percentEncodeGBK } from '../core/encoding.ts'
import { CacheRollbackError, EncodingError } from '../core/errors.ts'
import { DEFAULT_UA, requestHeaders } from '../core/http.ts'
import { restoreCache, writeCacheValue } from '../core/operation.ts'
import { operationMs } from './feedback.ts'
import { BridgeError, callNative } from './native.ts'

/** 将原生返回的 URL 字段还原为字节，统一处理未转义的 ASCII 尾字节。 */
function gbkBytes(encoded: string, length: number) {
  const bytes = new Uint8Array(length * 2)
  let offset = 0
  for (let i = 0; i < encoded.length; i++) {
    if (offset >= bytes.length)
      throw new EncodingError()
    let byte = encoded.charCodeAt(i)
    if (encoded[i] === '%') {
      const hex = encoded.slice(i + 1, i + 3)
      if (!/^[a-f0-9]{2}$/i.test(hex))
        throw new EncodingError()
      byte = Number.parseInt(hex, 16)
      i += 2
    }
    const min = offset % 2 === 0
      ? 0x81
      : 0x40
    if (byte < min || byte > 0xFE || byte === 0x7F)
      throw new EncodingError()
    bytes[offset++] = byte
  }
  if (offset !== bytes.length)
    throw new EncodingError()
  return bytes
}

/** ASCII 和欧元符号按单字节处理。原生只处理连续双字节字符。 */
export async function encodeGbkField(value: string): Promise<string> {
  if (/[\uD800-\uDFFF]/.test(value))
    throw new EncodingError()
  const parts = value.split(/([\u0080-\u20AB\u20AD-\uFFFF]+)/)
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (i % 2 === 0) {
      parts[i] = part.split('€').map(percentEncodeGBK).join('%80')
      continue
    }
    const result = await callNative<string>('utf8ToGbkUrlEncoded', part)
    if (typeof result !== 'string')
      throw new EncodingError()
    parts[i] = percentEncode(gbkBytes(result, part.length))
  }
  return parts.join('')
}

/**
 * 轻悦时光 WebView 运行时桥接代码
 *
 * 由 App 安装器显式创建服务，不在模块导入时访问原生边界。
 * 提供 FlutterJSBridge / Http / Cache / Cookie 等运行时类，
 * 作为书源 JS 代码与 Flutter App 原生层之间的通信桥梁。
 */

interface FlutterInAppWebView {
  callHandler: (handlerName: string, ...args: any[]) => Promise<any>
}

declare global {
  interface Window {
    flutter_inappwebview: FlutterInAppWebView
    gethelp: () => Promise<string> | string
  }
}

/** JS 与 Flutter 原生层通信桥接器 */
export class FlutterJSBridge {
  /** 桥接器是否已就绪 */
  isReady = false

  private listening = false

  constructor(private readonly cookieJar = true) {}

  /** 初始化桥接器，监听 WebView 平台就绪事件（前台 webview 里必须删除） */
  init() {
    if (this.isReady || this.listening)
      return
    const ready = () => {
      if (this.isReady)
        return
      this.isReady = true
      this.CookieJar()
    }
    if (window.flutter_inappwebview) {
      ready()
    }
    else {
      this.listening = true
      window.addEventListener('flutterInAppWebViewPlatformReady', ready, { once: true })
    }
  }

  /**
   * 通知原生页面初始化完成
   *
   * 仅在书源和 TTS 生效，webview 请勿使用
   *
   * 加载成功后才允许运行，否则会一直等待加载成功
   */
  async CookieJar() {
    try {
      await callNative('CookieJar', this.cookieJar)
    }
    catch (error) {
      console.error('汇报完成准备失败:', error instanceof BridgeError
        ? error.diagnostic()
        : { code: 'unknown' })
    }
  }

  async getSearchType(): Promise<SearchType> {
    const value = await callNative('getsearch')
    if (value === 0 || value === '0')
      return 'novel'
    if (value === 1 || value === '1')
      return 'audio'
    if (value === 2 || value === '2')
      return 'comic'
    return 'all'
  }

  private widthRequest?: { until: number, pending: Promise<unknown> }

  async screenWidth() {
    // 只合并并发预读，旋转或调整窗口后重新测量。
    const now = Date.now()
    if (!this.widthRequest || this.widthRequest.until <= now) {
      const pending = callNative('getWidth').catch(() => undefined)
      this.widthRequest = { until: now + operationMs, pending }
    }
    const request = this.widthRequest
    const width = Number(await request.pending)
    if (this.widthRequest === request)
      this.widthRequest = undefined
    return Number.isFinite(width) && width > 0
      ? width
      : undefined
  }

  /** 输出日志到 App（前台 webview 请勿使用） */
  async log(str: unknown): Promise<boolean> {
    try {
      const logStr = typeof str === 'string'
        ? str
        : JSON.stringify(str)
      return await callNative('log', logStr)
    }
    catch {
      return false
    }
  }

  /**
   * 书源调试时可输出 HTML 代码到前台
   * @param type - 原生数值调试类型
   * @param str - HTML 代码字符串
   */
  async text(type: NativeDebugType, str: string): Promise<boolean> {
    try {
      return await callNative('text', type, str)
    }
    catch {
      return false
    }
  }

  refreshExplore(): Promise<void> {
    return callNative('refreshExplore')
  }

  /** Toast 弹窗 */
  async showToast(str: string): Promise<boolean> {
    try {
      return await callNative('showToast', str)
    }
    catch {
      return false
    }
  }
}

/** 原生 transport 保留拒绝；get/head/post 便捷入口保持既有 null 约定，源操作使用核心的失败检查。 */
export class Http {
  private readonly pending = new Map<string, {
    response: Promise<TransportResponse | null>
    callers: Set<AppCall>
    reuseUntil: number
  }>()

  constructor(private readonly defaultUA = DEFAULT_UA) {}

  async request(method: 'get' | 'head' | 'post', url: string, opts: TransportOptions = {}, caller?: AppCall): Promise<TransportResponse | null> {
    const { headers, contentType } = requestHeaders(url, opts, method === 'post', this.defaultUA)
    const follow = opts.followRedirects ?? true
    const send = () => callNative<TransportResponse | null>(
      'http',
      method,
      url,
      method === 'post'
        ? opts.body ?? ''
        : '',
      JSON.stringify(headers),
      follow,
      contentType,
    )
    // 只有关闭原生 CookieJar 的普通读取能从参数确定身份。
    if (!caller || method === 'post' || opts.signal)
      return send()

    const key = JSON.stringify([
      method,
      url,
      follow,
      Object.keys(headers).sort().map(name => [name, headers[name]]),
    ])
    const now = Date.now()
    const current = this.pending.get(key)
    // 后续等待者不续期，避免连续刷新一直复用挂起的原生请求。
    if (current && now < current.reuseUntil) {
      // 单个回调内显式重复的请求按原顺序发出，与 Node 录制和回放一致。
      if (current.callers.has(caller))
        return send()
      current.callers.add(caller)
      return current.response
    }
    const response = send()
    this.pending.set(key, {
      response,
      callers: new Set([caller]),
      reuseUntil: now + operationMs,
    })
    try {
      return await response
    }
    finally {
      if (this.pending.get(key)?.response === response)
        this.pending.delete(key)
    }
  }

  // 原生可能一直没有回调。最后一个等待者离开后，下一次请求须能重新发出。
  release(caller: AppCall) {
    for (const [key, entry] of this.pending) {
      entry.callers.delete(caller)
      if (!entry.callers.size)
        this.pending.delete(key)
    }
  }

  async get(url: string, opts: Pick<TransportOptions, 'headers' | 'followRedirects'> = {}): Promise<TransportResponse | null> {
    return this.request('get', url, opts).catch(() => null)
  }

  async head(url: string, opts: Pick<TransportOptions, 'headers' | 'followRedirects'> = {}): Promise<TransportResponse | null> {
    return this.request('head', url, opts).catch(() => null)
  }

  async post(url: string, opts: TransportOptions = {}): Promise<TransportResponse | null> {
    return this.request('post', url, opts).catch(() => null)
  }
}

/** App 源内持久化缓存。原生调用失败时保留拒绝。 */
export class AppCache {
  private readonly writes = new Map<string, Promise<void>>()

  forCall(call: AppCall, action: boolean) {
    const wait = <T>(pending: Promise<T>) => action
      ? call.local(call.wait(pending), 'cache')
      : call.wait(pending)

    // 回调只约束自己的等待。原生写入和补偿结束后，同键的下一次访问才能派发。
    const access = async <T>(key: string, run: () => Promise<T>) => {
      while (this.writes.has(key))
        await wait(this.writes.get(key)!)
      call.check()
      return run()
    }

    const write = (key: string, value: string | null, before?: string | null) => access(key, () => {
      const native = writeCacheValue(this, key, value)
      const confirmed = wait(native).then((result) => {
        call.check()
        return result
      })
      // 回滚本身也是原生写入。即使本次等待超时，同键重试仍须等它落定。
      const settled = confirmed.catch(async () => {
        await native.catch(() => {})
        if (before !== undefined)
          await restoreCache(this, key, value, before)
      })
      const release = () => {
        this.writes.delete(key)
      }
      this.writes.set(key, settled.then(release, release))
      if (!action || before === undefined)
        return confirmed
      return confirmed.catch(async (error) => {
        // 原生明确拒绝时，在动作预算内核对补偿结果。超时和取消仍由后台收尾。
        if (!(error instanceof BridgeError))
          throw error
        try {
          await wait(settled)
        }
        catch (cause) {
          throw new CacheRollbackError('cache.rollback', { cause })
        }
        throw error
      })
    })

    const get = (key: string) => access(key, () => wait(this.get(key)))
    return {
      get,
      set: (key: string, value: string) => write(key, value),
      remove: (key: string) => write(key, null),
      commit: write,
      getLoginInfo: () => get('LoginInfo'),
    }
  }

  get(key: string): Promise<string | null> {
    return callNative('cache.get', key)
  }

  set(key: string, value: string): Promise<string | null> {
    return callNative('cache.set', key, value)
  }

  remove(key: string): Promise<string | null> {
    return callNative('cache.remove', key)
  }

  getLoginInfo(): Promise<string | null> {
    return this.get('LoginInfo')
  }
}

/** App Cookie 存储。原生调用失败时保留拒绝。 */
export class AppCookie {
  get(url: string): Promise<string | null> {
    return callNative('cookie.get', url)
  }

  remove(url: string): Promise<string | null> {
    return callNative('cookie.remove', url)
  }

  set(url: string, value: string): Promise<string | null> {
    return callNative('cookie.set', url, value)
  }

  setCookie(url: string, name: string, value: string): Promise<string | null> {
    return callNative('cookie.setcookie', url, name, value)
  }

  getCookie(url: string, name: string): Promise<string | null> {
    return callNative('cookie.getCookie', url, name)
  }
}

/**
 * 获取帮助信息（如联系方式等），App 会以弹窗形式展示
 * @returns 帮助信息字符串
 */
export function getHelp(author: string, homepage: string): string {
  return `作者: ${author} | 主页: ${homepage}`
}
