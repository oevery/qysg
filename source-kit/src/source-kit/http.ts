import type { HttpMethod, HttpOptions, HttpParameters, TransportOptions } from '../types/http.ts'
import { percentEncodeGBK } from './encoding.ts'
import { EncodingError } from './errors.ts'

export const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36'
const FORM_CONTENT_TYPE = 'application/x-www-form-urlencoded'

export class RequestOptionsError extends Error {
  constructor(readonly field: string) {
    super(field)
  }
}

function encodeParameters(parameters: HttpParameters, encode: (value: string) => string) {
  const pairs = Array.isArray(parameters) ? parameters : Object.entries(parameters)
  const fields: string[] = []
  try {
    for (const [key, value] of pairs) {
      if (value !== undefined)
        fields.push(`${encode(key)}=${encode(String(value))}`)
    }
    return fields.join('&')
  }
  catch (cause) {
    if (cause instanceof URIError)
      throw new EncodingError()
    throw cause
  }
}

function appendQuery(url: string, query: string) {
  if (!query)
    return url
  const fragmentIndex = url.indexOf('#')
  const base = fragmentIndex < 0 ? url : url.slice(0, fragmentIndex)
  const fragment = fragmentIndex < 0 ? '' : url.slice(fragmentIndex)
  if (!base.includes('?'))
    return `${base}?${query}${fragment}`
  const separator = base.endsWith('?') || base.endsWith('&') ? '' : '&'
  return `${base}${separator}${query}${fragment}`
}

export function prepareRequest(method: HttpMethod, url: string, options: HttpOptions) {
  const { query, form, formEncoding, throwOnHttpError, ...transport } = options
  if ((form !== undefined && transport.body !== undefined) || (form === undefined && formEncoding !== undefined))
    throw new RequestOptionsError('request.form')
  if (method !== 'post' && (form !== undefined || transport.body !== undefined))
    throw new RequestOptionsError(form === undefined ? 'request.body' : 'request.form')
  if (formEncoding !== undefined && formEncoding !== 'utf-8' && formEncoding !== 'gbk')
    throw new RequestOptionsError('request.formEncoding')
  if (form !== undefined) {
    transport.body = encodeParameters(form, formEncoding === 'gbk' ? percentEncodeGBK : encodeURIComponent)
    if (transport.contentType === undefined && !Object.keys(transport.headers ?? {}).some(key => key.toLowerCase() === 'content-type'))
      transport.contentType = FORM_CONTENT_TYPE
  }
  return { url: query ? appendQuery(url, encodeParameters(query, encodeURIComponent)) : url, transport, throwOnHttpError }
}

/** App 与本地环境共享显式头、来源与 POST 类型规则。 */
export function requestHeaders(url: string, opts: TransportOptions, post: boolean, defaultUA: string) {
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
