/** 书源调试输出：搜索、详情、目录、正文。 */
export type DebugType = 0 | 1 | 2 | 3

/**
 * HTTP 请求响应对象
 *
 * 通用返回字段:
 * - `method` — post / get / head
 * - `body` — 请求返回后的字节的 base64
 * - `headers` — `Record<string, string[]>` 可通过 `headers["key"]` 获取
 * - `statusCode` — HTTP 状态码
 * - `statusMessage` — 状态消息
 * - `data` — 返回后的字节格式化后的内容
 */
export interface HttpResponse {
  /** 本地解码可知时记录；原生未提供时保持未知。 */
  charset?: string
  method: string
  body: string
  headers: Record<string, string[]>
  statusCode: number
  statusMessage: string
  data: string
}

/**
 * HTTP 请求选项
 * - `headers` 必须是一个普通对象，内部会被 JSON.stringify 后传入原生层
 * - `body` 必须是字符串，且当不为空时会被视为 POST 请求（请务必在 headers 中带上 content-type）
 * - `contentType` 仅在 POST 请求时有效，用于指定 Content-Type，可从 `headers` 中自动获取
 * - `followRedirects` 是否自动跟随重定向，默认为 true
 */
export interface HttpOptions {
  signal?: AbortSignal
  /** 请求头对象，内部会被 JSON.stringify 后传入原生层 */
  headers?: Record<string, string>
  /** 请求体，当不为空时会被视为 POST 请求 */
  body?: string
  /** Content-Type，仅在 POST 请求时有效，可从 headers 中自动获取 */
  contentType?: string
  /** 是否自动跟随重定向，默认为 true */
  followRedirects?: boolean
}

/** 由 App 或本地环境提供的请求边界。 */
export interface HttpTransport {
  request: (method: 'get' | 'head' | 'post', url: string, opts?: HttpOptions) => Promise<HttpResponse | null>
}

/** App 与本地环境共享显式头、来源与 POST 类型规则。 */
export function requestHeaders(url: string, opts: HttpOptions, post: boolean, defaultUA: string) {
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(opts.headers ?? {}))
    headers[key.toLowerCase()] = value
  headers['user-agent'] ??= defaultUA
  const parsed = new URL(url)
  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
    headers.origin ??= parsed.origin
    headers.referer ??= `${parsed.origin}/`
  }
  const contentType = post ? opts.contentType ?? headers['content-type'] ?? '' : ''
  if (post && (opts.contentType !== undefined || 'content-type' in headers))
    headers['content-type'] = contentType
  return { headers, contentType }
}
