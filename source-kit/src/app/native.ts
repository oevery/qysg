import type { HttpTransport, TransportOptions, WebViewSession } from '../types/http.ts'
import type { BrowserStartOptions, SessionTransportResponse, SheetOptions, WebViewOptions } from '../types/runtime.ts'
import { isStandardBase64 } from '../core/encoding.ts'
import { operationMs } from './feedback.ts'

// 离线回放区分会话 GET 的游客回退、POST 的 XHR 和普通阅读脚本。
export const SESSION_GET_SCRIPT = '/* qysg-session-get */'
export const NATIVE_IDENTITY_SCRIPT = '/* qysg-native-identity */'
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

interface Identity {
  token: string
  expiresAt: number
}

// 同一令牌被拒后，短期使用游客策略，避免每章重新启动 WebView。
function markGuest(identity: Identity) {
  identity.token = ''
  identity.expiresAt = Date.now() + 60_000
}

// 在目标页面中读取，刷新凭据始终由站点管理。JWT 过期时间仅用于调度。
function readIdentity(origin: string, key: string) {
  if (location.origin !== origin)
    return ''
  const token = localStorage.getItem(key) ?? ''
  let expiresAt = Date.now() + 60_000
  if (token) {
    try {
      const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
      const { exp } = JSON.parse(atob(payload))
      if (Number.isFinite(exp))
        expiresAt = exp * 1000 - 30_000
    }
    catch {
      // 非 JWT 短期复用，由服务端鉴权。
    }
  }
  return JSON.stringify({ token, expiresAt })
}

/** 严格 SDK 入口：原生调用失败直接拒绝，不伪装成正常空结果。 */
export class AppBrowser {
  private readonly identities = new Map<string, {
    pending: Promise<Identity>
    pendingUntil: number
    value?: Identity
  }>()

  clearIdentities() {
    this.identities.clear()
  }

  private async identity(page: URL, tokenKey: string, rejected?: Identity): Promise<Identity> {
    const key = JSON.stringify([page.origin, tokenKey])
    const current = this.identities.get(key)
    if (current && (current.value?.expiresAt ?? current.pendingUntil) > Date.now() && (!rejected || current.value !== rejected))
      return current.pending

    const args = JSON.stringify([page.origin, tokenKey])
    const script = `${NATIVE_IDENTITY_SCRIPT}(${readIdentity.toString()})(...${args})`
    const pending: Promise<Identity> = this.load({ url: page.href, script }).then((raw) => {
      const identity: Identity = raw
        ? JSON.parse(raw)
        : { token: '', expiresAt: 0 }
      if (typeof identity.token !== 'string' || !Number.isFinite(identity.expiresAt) || /[\r\n]/.test(identity.token))
        throw new BridgeError('call', 'webview')
      const active = this.identities.get(key)
      if (!active)
        throw new BridgeError('call', 'webview')
      if (active.pending !== pending)
        return active.pending
      if (rejected && identity.token === rejected.token)
        markGuest(identity)
      active.value = identity
      return identity
    })
    // 原生调用可能永远不返回，后来的等待者不能延长复用期限。
    this.identities.set(key, { pending, pendingUntil: Date.now() + operationMs })
    try {
      return await pending
    }
    catch (error) {
      if (this.identities.get(key)?.pending === pending)
        this.identities.delete(key)
      throw error
    }
  }

  async sheet({ url, title, html }: SheetOptions) {
    if (html === undefined)
      await callNative('startBrowserDp', url, title)
    else
      await callNative('startBrowserDpwithHtml', url, html, title)
  }

  async sessionRequest(sourceUrl: string, method: 'get' | 'post', url: string, session: WebViewSession, options: TransportOptions, transport: HttpTransport, check?: () => void): Promise<SessionTransportResponse | null> {
    const { origin } = new URL(sourceUrl)
    const page = new URL(session.page, origin)
    if (session.transport === 'native') {
      const send = (identity: Identity) => {
        check?.()
        if (!identity.token)
          return null
        return transport.request(method, url, {
          ...options,
          headers: { ...options.headers, authorization: `Bearer ${identity.token}` },
        }).then((result) => {
          if (!result)
            throw new BridgeError('call', 'http')
          return result
        })
      }
      const identity = await this.identity(page, session.tokenKey)
      const response = await send(identity)
      if (method !== 'get' || response?.statusCode !== 401)
        return response
      check?.()
      const next = await this.identity(page, session.tokenKey, identity)
      if (!next.token || next.token === identity.token)
        return response
      const retry = await send(next)
      if (retry?.statusCode === 401)
        markGuest(next)
      return retry
    }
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
