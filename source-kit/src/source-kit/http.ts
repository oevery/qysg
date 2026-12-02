import type { HttpOptions } from '../types/http.ts'

export const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36'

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
