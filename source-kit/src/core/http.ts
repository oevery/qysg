import type { HttpHeaders, HttpMethod, HttpOptions, HttpParameters, TransportOptions } from '../types/http.ts'
import { percentEncodeGBK } from './encoding.ts'
import { EncodingError } from './errors.ts'

export const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36'
const FORM_CONTENT_TYPE = 'application/x-www-form-urlencoded'

export class RequestOptionsError extends Error {
  constructor(readonly field: string) {
    super(field)
  }
}

export function parameterPairs(parameters: HttpParameters): readonly (readonly [string, string | number | boolean | undefined])[] {
  return Array.isArray(parameters)
    ? parameters
    : Object.entries(parameters)
}

function* definedParameters(parameters: HttpParameters) {
  for (const [key, value] of parameterPairs(parameters)) {
    if (value !== undefined) {
      yield [
        key,
        String(value),
      ] as const
    }
  }
}

function encodeParameters(parameters: HttpParameters, encode: (value: string) => string) {
  const fields: string[] = []
  try {
    for (const [key, value] of definedParameters(parameters))
      fields.push(`${encode(key)}=${encode(value)}`)
    return fields.join('&')
  }
  catch (cause) {
    if (cause instanceof URIError)
      throw new EncodingError()
    throw cause
  }
}

/** 在片段前追加 UTF-8 参数，保留原查询串与重复键。 */
export function withQuery(url: string, parameters: HttpParameters) {
  const query = encodeParameters(parameters, encodeURIComponent)
  if (!query)
    return url
  const fragmentIndex = url.indexOf('#')
  const base = fragmentIndex < 0
    ? url
    : url.slice(0, fragmentIndex)
  const fragment = fragmentIndex < 0
    ? ''
    : url.slice(fragmentIndex)
  if (!base.includes('?'))
    return `${base}?${query}${fragment}`
  const separator = base.endsWith('?') || base.endsWith('&')
    ? ''
    : '&'
  return `${base}${separator}${query}${fragment}`
}

async function encodeNativeForm(form: HttpParameters, encode: (value: string) => Promise<string>) {
  const fields: string[] = []
  for (const [key, value] of definedParameters(form))
    fields.push(`${await encode(key)}=${await encode(value)}`)
  return fields.join('&')
}

export function prepareRequest(method: HttpMethod, url: string, options: HttpOptions, encodeGbkField?: (value: string) => Promise<string>) {
  const { query, form, formEncoding, json, throwOnHttpError, headers, ...rest } = options
  const transport: TransportOptions = rest
  if (headers)
    transport.headers = Object.fromEntries(Object.entries(headers).filter((entry): entry is [string, string] => entry[1] !== undefined))
  if (json !== undefined) {
    if (method !== 'post' || form !== undefined || transport.body !== undefined)
      throw new RequestOptionsError('request.json')
    try {
      transport.body = JSON.stringify(json)
    }
    catch {
      throw new RequestOptionsError('request.json')
    }
    if (transport.body === undefined)
      throw new RequestOptionsError('request.json')
  }
  if ((form !== undefined && transport.body !== undefined) || (form === undefined && formEncoding !== undefined))
    throw new RequestOptionsError('request.form')
  if (method !== 'post' && (form !== undefined || transport.body !== undefined || transport.dynamicBody !== undefined)) {
    throw new RequestOptionsError(form === undefined
      ? 'request.body'
      : 'request.form')
  }
  if (formEncoding !== undefined && formEncoding !== 'utf-8' && formEncoding !== 'gbk')
    throw new RequestOptionsError('request.formEncoding')
  if ((form !== undefined || json !== undefined) && transport.contentType === undefined
    && !Object.keys(transport.headers ?? {}).some(key => key.toLowerCase() === 'content-type')) {
    transport.contentType = form !== undefined
      ? FORM_CONTENT_TYPE
      : 'application/json; charset=utf-8'
  }
  const prepared = {
    url: query
      ? withQuery(url, query)
      : url,
    transport,
    throwOnHttpError,
  }
  if (form === undefined)
    return prepared
  if (formEncoding === 'gbk' && typeof TextDecoder !== 'function' && encodeGbkField) {
    return encodeNativeForm(form, encodeGbkField).then((body) => {
      transport.body = body
      return prepared
    })
  }
  transport.body = encodeParameters(form, formEncoding === 'gbk'
    ? percentEncodeGBK
    : encodeURIComponent)
  return prepared
}

export function normalizeHeaders(input: HttpHeaders = {}, defaults?: Record<string, string>) {
  const headers = { ...defaults }
  for (const [key, value] of Object.entries(input)) {
    const name = key.toLowerCase()
    if (value === undefined)
      delete headers[name]
    else
      headers[name] = value
  }
  return headers
}

/** App 与本地环境共享显式头、来源与 POST 类型规则。 */
export function requestHeaders(url: string, opts: TransportOptions, post: boolean, defaultUA: string) {
  const headers = normalizeHeaders(opts.headers)
  headers['user-agent'] ??= defaultUA
  const parsed = new URL(url)
  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
    headers.origin ??= parsed.origin
    headers.referer ??= `${parsed.origin}/`
  }
  const contentType = post
    ? opts.contentType ?? headers['content-type'] ?? ''
    : ''
  if (post && (opts.contentType !== undefined || 'content-type' in headers))
    headers['content-type'] = contentType
  return { headers, contentType }
}
