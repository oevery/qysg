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
