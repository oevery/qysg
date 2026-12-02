import type { HttpOptions, HttpResponse } from '../types/index.ts'
import type { NativeDebugType } from './protocol.ts'
import { DEFAULT_UA, requestHeaders } from '../source-kit/http.ts'
/* eslint-disable unused-imports/no-unused-vars */

import { AppBrowser, BridgeError, callNative } from './native.ts'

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
  readonly browser = new AppBrowser()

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
      console.error('汇报完成准备失败:', error instanceof BridgeError ? error.diagnostic() : { code: 'unknown' })
    }
  }

  // ── 设备信息 ──

  /** 获取应用编译版本 */
  async getBuildNumber(): Promise<number> {
    try {
      return await callNative('buildNumber')
    }
    catch (error) {
      return 0
    }
  }

  /** 获取应用版本（如 `"1.2.3"`） */
  async getVersion(): Promise<string> {
    try {
      return await callNative('version')
    }
    catch {
      return '0.0.0'
    }
  }

  /** 获取设备唯一 ID */
  async getDeviceId(): Promise<string> {
    try {
      return await callNative('id')
    }
    catch {
      return ''
    }
  }

  /** 获取设备平台（返回 windows/macos/ios/ohos/android） */
  async getDevice(): Promise<'windows' | 'macos' | 'ios' | 'ohos' | 'android' | string> {
    try {
      return await callNative('device')
    }
    catch {
      return ''
    }
  }

  /** 获取默认 User-Agent（webview 里禁止使用，请用 `navigator.userAgent`） */
  async getWebViewUA() {
    try {
      return await callNative('getWebViewUA')
    }
    catch {
      return ''
    }
  }

  // ── 文本处理 ──

  /** 将简体字转成繁体字 */
  async toTraditional(str: string): Promise<string> {
    try {
      return await callNative('toTraditional', str)
    }
    catch {
      return ''
    }
  }

  /** 将繁体字转成简体字 */
  async toSimplified(str: string): Promise<string> {
    try {
      return await callNative('toSimplified', str)
    }
    catch {
      return ''
    }
  }

  /** 将 UTF-8 字符串转到 GBK 并 URL 编码 */
  async utf8ToGbkUrlEncoded(str: string): Promise<string> {
    try {
      return await callNative('utf8ToGbkUrlEncoded', str)
    }
    catch {
      return ''
    }
  }

  /** UTF-8 字符串转 Base64 */
  async base64Encode(str: string): Promise<string> {
    try {
      return await callNative('base64encode', str)
    }
    catch {
      return ''
    }
  }

  /** Base64 转 UTF-8 字符串 */
  async base64Decode(str: string): Promise<string> {
    try {
      return await callNative('base64decode', str)
    }
    catch {
      return ''
    }
  }

  // ── 日志与提示 ──

  /** 输出日志到 App（前台 webview 请勿使用） */
  async log(str: any): Promise<boolean> {
    try {
      const logStr = typeof str === 'string' ? str : JSON.stringify(str)
      return await callNative('log', logStr)
    }
    catch {
      return false
    }
  }

  /**
   * 书源调试时可输出 HTML 代码到前台
   * @param type - 原生数值调试类型，保留此兼容入口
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

  // ── 浏览器控制 ──

  /** 通过 URL 打开外部应用 */
  async openUrl(url: string): Promise<boolean> {
    try {
      return await this.browser.open(url)
    }
    catch {
      return false
    }
  }

  /** 通过 URL 打开外部应用并附带 MIME 类型 */
  async openUrlWithMimeType(url: string, mimeType: string): Promise<boolean> {
    try {
      return await this.browser.open(url, { mimeType })
    }
    catch {
      return false
    }
  }

  /**
   * 启动前台 WebView 访问链接并获取结束时的 HTML，可用于手工过盾
   * @param url - 网址
   * @param title - 标题
   * @param headers - 请求头对象
   */
  async startBrowser(url: string, title: string, headers: Record<string, string>): Promise<string> {
    try {
      return await this.browser.start({ url, title, headers })
    }
    catch {
      return ''
    }
  }

  /**
   * 启动前台 WebView 并对每次打开的 URL 进行拦截
   * @param url - 网址
   * @param title - 标题
   * @param headers - 请求头对象
   */
  async startBrowserWithShouldOverrideUrlLoading(url: string, title: string, headers: Record<string, string>): Promise<string> {
    try {
      return await this.browser.start({ url, title, headers, intercept: true })
    }
    catch {
      return ''
    }
  }

  /** 专门为段评设置的半屏显示，不返回任何东西 */
  async startBrowserDp(url: string, title: string): Promise<string> {
    try {
      return await callNative('startBrowserDp', url, title)
    }
    catch {
      return ''
    }
  }

  /** 仅前台 webview 可以使用，返回按钮，返回上一个页面 */
  async back() {
    try {
      return await callNative('back')
    }
    catch {
      return false
    }
  }

  // ── WebView 操作 ──

  /**
   * 使用 WebView 访问网络
   * @param url - 目标 URL（html 内如果有相对路径的资源不传入 url 访问不了）
   * @param js - 用来取返回值的 JS 语句，没有就返回整个源代码
   * @param html - 直接用 WebView 载入的 HTML（为空则直接访问 url）
   * @param body - 当参数不为空时为 POST 请求，此时请务必在 header 中带上 content-type
   * @param headers - 请求头对象
   */
  async webview(url: string, js: string, html: string, body: string, headers: Record<string, string>): Promise<string> {
    try {
      return await this.browser.load({ url, script: js, html, body, headers })
    }
    catch {
      return ''
    }
  }

  /**
   * 使用 WebView 并通过 URL 正则拦截获取重定向 URL
   * @param url - 目标 URL
   * @param js - 用来取返回值的 JS 语句，没有就返回整个源代码
   * @param html - 直接用 WebView 载入的 HTML（为空则直接访问 URL）
   * @param body - 当参数不为空时为 POST 请求，此时请务必在 headers 中带上 content-type
   * @param headers - 请求头对象
   * @param overrideUrlRegex - 正则表达式，匹配到则返回该 URL，否则返回 JS 获取的内容
   */
  async webViewGetOverrideUrl(url: string, js: string, html: string, body: string, headers: Record<string, string>, overrideUrlRegex: string): Promise<string> {
    try {
      return await this.browser.load({ url, script: js, html, body, headers, capture: { kind: 'url', pattern: overrideUrlRegex } })
    }
    catch {
      return ''
    }
  }

  /**
   * 使用 WebView 获取资源 URL
   * @param url - 目标 URL
   * @param js - 用来取返回值的 JS 语句，没有就返回整个源代码
   * @param html - 直接用 WebView 载入的 HTML（为空则直接访问 URL）
   * @param body - 当参数不为空时为 POST 请求，此时请务必在 headers 中带上 content-type
   * @param headers - 请求头对象
   * @param urlregex - 正则表达式，匹配到则返回该资源 URL，否则返回 JS 获取的内容
   */
  async webViewGetSource(url: string, js: string, html: string, body: string, headers: Record<string, string>, urlregex: string): Promise<string> {
    try {
      return await this.browser.load({ url, script: js, html, body, headers, capture: { kind: 'source', pattern: urlregex } })
    }
    catch {
      return ''
    }
  }

  // ── 其他 ──

  /**
   * 让用户输入图片验证码
   * @param str - 图片链接（为空则直接让用户输入验证码）
   * @param header - 请求的 header 头，必须是 JSON 字符串
   * @returns 用户输入的验证码
   */
  async getVerificationCode(str: string, header: string): Promise<string> {
    try {
      return await callNative('getVerificationCode', str, header)
    }
    catch {
      return ''
    }
  }

  /** 提交 bookUrl，App 会调用书源 info 函数来获取这本书的信息 */
  async addbook(bookUrl: string): Promise<string> {
    try {
      return await callNative('addbook', bookUrl)
    }
    catch {
      return ''
    }
  }
}

/** 原生 transport 保留拒绝；get/head/post 便捷入口保持既有 null 约定，源操作使用核心的失败检查。 */
export class Http {
  constructor(private readonly defaultUA = DEFAULT_UA) {}

  async request(method: 'get' | 'head' | 'post', url: string, opts: HttpOptions = {}): Promise<HttpResponse | null> {
    const { headers, contentType } = requestHeaders(url, opts, method === 'post', this.defaultUA)
    return await callNative(
      'http',
      method,
      url,
      method === 'post' ? opts.body ?? '' : '',
      JSON.stringify(headers),
      opts.followRedirects ?? true,
      contentType,
    )
  }

  async get(url: string, opts: Pick<HttpOptions, 'headers' | 'followRedirects'> = {}): Promise<HttpResponse | null> {
    return this.request('get', url, opts).catch(() => null)
  }

  async head(url: string, opts: Pick<HttpOptions, 'headers' | 'followRedirects'> = {}): Promise<HttpResponse | null> {
    return this.request('head', url, opts).catch(() => null)
  }

  async post(url: string, opts: HttpOptions = {}): Promise<HttpResponse | null> {
    return this.request('post', url, opts).catch(() => null)
  }
}

/** 持久化键值缓存（App 内部 Storage） */
export class AppCache {
  constructor(private readonly options: { failure: 'throw' | 'fallback' } = { failure: 'fallback' }) {}

  /** 读取缓存 */
  async get(key: string): Promise<string | null> {
    try {
      return await callNative('cache.get', key)
    }
    catch (error) {
      if (this.options.failure === 'throw')
        throw error
      return null
    }
  }

  /** 写入缓存 */
  async set(key: string, value: string): Promise<string | null> {
    try {
      return await callNative('cache.set', key, value)
    }
    catch (error) {
      if (this.options.failure === 'throw')
        throw error
      return null
    }
  }

  /** 删除缓存 */
  async remove(key: string): Promise<string | null> {
    try {
      return await callNative('cache.remove', key)
    }
    catch (error) {
      if (this.options.failure === 'throw')
        throw error
      return null
    }
  }

  /** 获取弹窗登录输入内容（返回 JSON 格式或空，需自行转换） */
  async getLoginInfo(): Promise<string | null> {
    return await this.get('LoginInfo')
  }

  /** 保存弹窗登录输入内容（必须 JSON.stringify 后传入） */
  async putLoginInfo(info: string): Promise<string | null> {
    return await this.set('LoginInfo', info)
  }

  /** 获取书本变量 */
  async getbookVariable(bookUrl: string): Promise<string | null> {
    return await this.get(bookUrl)
  }

  /** 写入书本变量 */
  async setbookVariable(bookUrl: string, value: string): Promise<string | null> {
    return await this.set(bookUrl, value)
  }
}

/** Cookie 管理器 */
export class AppCookie {
  constructor(private readonly options: { failure: 'throw' | 'fallback' } = { failure: 'fallback' }) {}

  /** 通过 URL 获取当前 URL 的所有 Cookie */
  async get(url: string): Promise<string | null> {
    try {
      return await callNative('cookie.get', url)
    }
    catch (error) {
      if (this.options.failure === 'throw')
        throw error
      return null
    }
  }

  /** 通过 URL 删除当前 URL 的所有 Cookie */
  async remove(url: string): Promise<string | null> {
    try {
      return await callNative('cookie.remove', url)
    }
    catch (error) {
      if (this.options.failure === 'throw')
        throw error
      return null
    }
  }

  /** 通过 URL 保存当前 URL 的所有 Cookie */
  async set(url: string, value: string): Promise<string | null> {
    try {
      return await callNative('cookie.set', url, value)
    }
    catch (error) {
      if (this.options.failure === 'throw')
        throw error
      return null
    }
  }

  /** 设置单独一个 Cookie */
  async setCookie(url: string, key: string, value: string): Promise<string | null> {
    try {
      return await callNative('cookie.setcookie', url, key, value)
    }
    catch (error) {
      if (this.options.failure === 'throw')
        throw error
      return null
    }
  }

  /** 通过 URL 获取单个 Cookie 的值 */
  async getCookie(url: string, value: string): Promise<string | null> {
    try {
      return await callNative('cookie.getCookie', url, value)
    }
    catch (error) {
      if (this.options.failure === 'throw')
        throw error
      return null
    }
  }
}

/**
 * 获取帮助信息（如联系方式等），App 会以弹窗形式展示
 * @returns 帮助信息字符串
 */
export function getHelp(author: string, homepage: string): string {
  return `作者: ${author} | 主页: ${homepage}`
}
