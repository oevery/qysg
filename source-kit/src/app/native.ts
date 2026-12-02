import type { SessionResponse, WebViewSession } from '../types/runtime.ts'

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

export interface WebViewOptions {
  url: string
  script?: string
  html?: string
  body?: string
  headers?: Record<string, string>
  capture?: { kind: 'url' | 'source', pattern: string }
}

/** 严格 SDK 入口：原生调用失败直接拒绝，不伪装成正常空结果。 */
export class AppBrowser {
  async sessionGet(sourceUrl: string, url: string, session: WebViewSession): Promise<SessionResponse | null> {
    const { origin } = new URL(sourceUrl)
    const page = new URL(session.page, origin)
    const target = new URL(url)
    if (page.protocol !== 'https:' || page.origin !== origin || target.origin !== origin)
      throw new TypeError('session.origin')
    // WebView 的同步脚本可直接返回字符串。凭据仅在实际加载的同源页面中读取。
    const script = `(() => {
      if (location.origin !== ${JSON.stringify(origin)}) return '';
      const token = localStorage.getItem(${JSON.stringify(session.tokenKey)});
      if (!token) return '';
      const policy = document.createElement('meta');
      policy.httpEquiv = 'Content-Security-Policy';
      policy.content = "connect-src 'self'";
      document.head.appendChild(policy);
      const xhr = new XMLHttpRequest();
      xhr.open('GET', ${JSON.stringify(target.href)}, false);
      xhr.setRequestHeader('Authorization', 'Bearer ' + token);
      xhr.send();
      return JSON.stringify({statusCode: xhr.status, data: xhr.responseText});
    })()`
    const raw = await this.load({ url: page.href, script })
    if (!raw)
      return null
    return JSON.parse(raw)
  }

  open(url: string, options: { mimeType?: string } = {}): Promise<boolean> {
    return callNative('openurl', url, options.mimeType ?? '')
  }

  start(options: { url: string, title: string, headers?: Record<string, string>, intercept?: boolean }): Promise<string> {
    return callNative(
      options.intercept ? 'startBrowserWithShouldOverrideUrlLoading' : 'startBrowser',
      options.url,
      options.title,
      JSON.stringify(options.headers ?? {}),
    )
  }

  load(options: WebViewOptions): Promise<string> {
    return callNative(
      'webview',
      options.url,
      options.script ?? '',
      options.html ?? '',
      options.body ?? '',
      JSON.stringify(options.headers ?? {}),
      options.capture?.kind === 'url' ? options.capture.pattern : '',
      options.capture?.kind === 'source' ? options.capture.pattern : '',
    )
  }
}
