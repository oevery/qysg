import type { TransportOptions, WebViewSession } from '../types/http.ts'
import type { BrowserStartOptions, SessionTransportResponse, SheetOptions, WebViewOptions } from '../types/runtime.ts'
import { isStandardBase64 } from '../core/encoding.ts'

// 离线回放区分会话 GET 的游客回退、POST 的 XHR 和普通阅读脚本。
export const SESSION_GET_SCRIPT = '/* qysg-session-get */'
export const SESSION_POST_SCRIPT = '/* qysg-session-post */'

export class BridgeError extends Error {
  constructor(readonly code: 'unavailable' | 'call', readonly handler: string, cause?: unknown) {
    super(`bridge.${code}: ${handler}`, { cause })
    this.name = 'BridgeError'
  }

  diagnostic() {
    return { code: this.code, handler: this.handler }
  }
}

/** 公开诊断不包含调用参数和原生异常消息，避免泄露凭据。 */
export async function callNative<T>(handler: string, ...args: unknown[]): Promise<T> {
  if (typeof window === 'undefined' || !window.flutter_inappwebview)
    throw new BridgeError('unavailable', handler)
  try {
    return await window.flutter_inappwebview.callHandler(handler, ...args)
  }
  catch (cause) {
    throw new BridgeError('call', handler, cause)
  }
}

export async function openBook(bookUrl: string) {
  await callNative('addbook', bookUrl)
}

export async function searchBooks(keyword: string) {
  await callNative('searchbook', keyword)
}

// 在独立 WebView 中同步执行，只从当前同源页面读取身份，不能引用外层变量。
function requestSession(origin: string, tokenKey: string, method: string, url: string, headers: Record<string, string>, body: string | null) {
  if (location.origin !== origin)
    return ''
  const token = localStorage.getItem(tokenKey)
  if (!token)
    return ''
  const policy = document.createElement('meta')
  policy.httpEquiv = 'Content-Security-Policy'
  policy.content = 'connect-src \'self\''
  document.head.appendChild(policy)
  const xhr = new XMLHttpRequest()
  xhr.open(method, url, false)
  for (const name of Object.keys(headers))
    xhr.setRequestHeader(name, headers[name])
  xhr.setRequestHeader('Authorization', `Bearer ${token}`)
  xhr.send(body)
  return JSON.stringify({ statusCode: xhr.status, data: xhr.responseText })
}

/** 严格 SDK 入口：原生调用失败直接拒绝，不伪装成正常空结果。 */
export class AppBrowser {
  async sheet({ url, title, html }: SheetOptions) {
    if (html === undefined)
      await callNative('startBrowserDp', url, title)
    else
      await callNative('startBrowserDpwithHtml', url, html, title)
  }

  async sessionRequest(sourceUrl: string, method: 'get' | 'post', url: string, session: WebViewSession, options: TransportOptions): Promise<SessionTransportResponse | null> {
    const { origin } = new URL(sourceUrl)
    const page = new URL(session.page, origin)
    const headers = { ...options.headers }
    if (options.contentType !== undefined)
      headers['content-type'] = options.contentType
    const marker = method === 'post'
      ? SESSION_POST_SCRIPT
      : SESSION_GET_SCRIPT
    const args = JSON.stringify([
      origin,
      session.tokenKey,
      method.toUpperCase(),
      url,
      headers,
      options.body ?? null,
    ])
    const script = `${marker}(${requestSession.toString()})(...${args})`
    const raw = await this.load({ url: page.href, script })
    if (!raw)
      return null
    return JSON.parse(raw)
  }

  open(url: string, options: { mimeType?: string } = {}): Promise<boolean> {
    return callNative('openurl', url, options.mimeType ?? '')
  }

  start(options: BrowserStartOptions): Promise<string> {
    return callNative(
      options.intercept ? 'startBrowserWithShouldOverrideUrlLoading' : 'startBrowser',
      options.url,
      options.title,
      JSON.stringify(options.headers ?? {}),
    )
  }

  async startHtml(
    { title, html }: { title: string, html: string },
    open: (page: BrowserStartOptions) => Promise<string> = page => this.start(page),
  ): Promise<string> {
    const result = await callNative<unknown>('base64encode', html)
    const encoded = typeof result === 'string'
      ? result.replace(/\s/g, '')
      : ''
    if (!isStandardBase64(encoded))
      throw new BridgeError('call', 'base64encode')
    return open({ title, url: `data:text/html;base64,${encoded}` })
  }

  load(options: WebViewOptions): Promise<string> {
    return callNative(
      'webview',
      options.url,
      options.script ?? '',
      options.html ?? '',
      options.body ?? '',
      JSON.stringify(options.headers ?? {}),
      options.capture?.kind === 'url'
        ? options.capture.pattern
        : '',
      options.capture?.kind === 'source'
        ? options.capture.pattern
        : '',
    )
  }
}
