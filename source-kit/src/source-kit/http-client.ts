import type { HttpClient, HttpClientDefaults, HttpClientOptions, HttpMethod, HttpOptions, HttpParameters, HttpRequestOptions, HttpResponse, SessionHttpClient, SessionRequestOptions, SessionResponse, SourceHttp, WebViewSession } from '../types/http.ts'
import { normalizeHeaders, parameterPairs, RequestOptionsError, withQuery } from './http.ts'

function parseUrl(value: string, base?: URL) {
  try {
    return new URL(value, base)
  }
  catch {
    throw new RequestOptionsError('request.url')
  }
}

function absoluteUrl(path: string, query?: HttpParameters) {
  parseUrl(path)
  return query
    ? withQuery(path, query)
    : path
}

function clientUrl({ baseUrl, query = {} }: HttpClientDefaults) {
  const base = parseUrl(baseUrl)
  if (!/^https?:$/.test(base.protocol) || /[?#]/.test(baseUrl) || base.username || base.password)
    throw new RequestOptionsError('request.baseUrl')
  const prefix = base.href.replace(/\/$/, '')
  const defaults = parameterPairs(query).map(([key, value]) => [key, value] as const)

  return (path: string, params: HttpParameters = {}) => {
    const absolute = /^(?:[a-z][\w+.-]*:|\/\/)/i.test(path)
    const target = parseUrl(absolute
      ? path
      : `${prefix}/${path.replace(/^\//, '')}`, base)
    if (target.protocol !== base.protocol || target.origin !== base.origin || target.username || target.password)
      throw new RequestOptionsError('request.origin')
    // URL 会重编码查询中的单引号等字符，保留站点传入的原查询串。
    const suffix = path.search(/[?#]/)
    const address = suffix < 0
      ? target.href
      : target.href.split(/[?#]/, 1)[0] + path.slice(suffix)
    const pairs = parameterPairs(params)
    const supplied = new Set(pairs.map(([key]) => key))
    const missing = defaults.filter(([key]) => !supplied.has(key) && !target.searchParams.has(key))
    return withQuery(address, [
      ...pairs,
      ...missing,
    ])
  }
}

/** 客户端只负责配置与调用形式。执行、取消、回放和响应检查仍由运行时负责。 */
export function createHttp(
  request: (method: HttpMethod, url: string, opts?: HttpOptions) => Promise<HttpResponse>,
  sessionRequest: (method: 'get' | 'post', url: string, session: WebViewSession, opts: HttpOptions) => Promise<SessionResponse>,
): SourceHttp {
  function makeRequest(url: HttpClient['url'] = absoluteUrl, defaults?: Record<string, string>, bound?: WebViewSession) {
    function send(path: string, options: SessionRequestOptions & { session: WebViewSession }): Promise<SessionResponse>
    function send(path: string, options?: HttpRequestOptions): Promise<HttpResponse>
    async function send(path: string, options: HttpRequestOptions | (SessionRequestOptions & { session: WebViewSession }) = {}) {
      const { method = 'GET', session = bound, query, ...opts } = options
      if (bound && options.session !== undefined)
        throw new RequestOptionsError('session.override')
      if (method !== 'GET' && method !== 'POST' && method !== 'HEAD')
        throw new RequestOptionsError('request.method')
      const target = url(path, query)
      if (opts.headers || defaults)
        opts.headers = normalizeHeaders(opts.headers, defaults)
      if (session) {
        if (method === 'HEAD')
          throw new RequestOptionsError('request.method')
        return sessionRequest(method === 'POST'
          ? 'post'
          : 'get', target, session, opts)
      }
      return request(method === 'POST'
        ? 'post'
        : method === 'HEAD'
          ? 'head'
          : 'get', target, opts)
    }
    return send
  }

  function create(options: HttpClientDefaults & { session: WebViewSession }): SessionHttpClient
  function create(options: HttpClientOptions): HttpClient
  function create(options: HttpClientDefaults & { session?: WebViewSession }) {
    const url = clientUrl(options)
    const bound = options.session && { ...options.session }
    return Object.assign(makeRequest(url, normalizeHeaders(options.headers), bound), { url })
  }

  const http = makeRequest()
  return Object.assign(http, {
    create,
    get: (url, opts) => request('get', url, opts),
    head: (url, opts) => request('head', url, opts),
    post: (url, opts) => request('post', url, opts),
    getWithSession: (url, session, opts) => http(url, { ...opts, session, method: 'GET' }),
  } satisfies Pick<SourceHttp, 'create' | 'get' | 'head' | 'post' | 'getWithSession'>)
}
