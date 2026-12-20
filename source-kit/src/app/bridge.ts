import type { TransportOptions, TransportResponse } from '../types/index.ts'
import type { NativeDebugType } from './protocol.ts'
import { DEFAULT_UA, requestHeaders } from '../source-kit/http.ts'
import { BridgeError, callNative } from './native.ts'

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

  async screenWidth() {
    const width = Number(await callNative('getWidth').catch(() => undefined))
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
  constructor(private readonly defaultUA = DEFAULT_UA) {}

  async request(method: 'get' | 'head' | 'post', url: string, opts: TransportOptions = {}): Promise<TransportResponse | null> {
    const { headers, contentType } = requestHeaders(url, opts, method === 'post', this.defaultUA)
    return await callNative(
      'http',
      method,
      url,
      method === 'post'
        ? opts.body ?? ''
        : '',
      JSON.stringify(headers),
      opts.followRedirects ?? true,
      contentType,
    )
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
