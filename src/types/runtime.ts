import type { Q } from './html'
import type { HttpOptions, HttpResponse, HttpTransport } from './http'
import type { SourceMethods } from './source'

/** 显式调试页面类别；列表包含搜索和发现，不从操作名自动推断。 */
export type DebugType = 'list' | 'info' | 'chapter' | 'content'

export type SourceErrorCode = 'transport' | 'response' | 'http' | 'parse' | 'operation' | 'encoding' | 'pagination' | 'budget' | 'mismatch' | 'timeout' | 'cancelled' | 'unsupported' | 'io'

export interface ErrorContext {
  sourceId: string
  operation: keyof SourceMethods
  requestId?: number
  statusCode?: number
  field?: string
}

export interface RuntimeServices {
  transport: HttpTransport
  debug?: (type: DebugType, data: string) => unknown
  document?: Document
  check?: () => void
  maxPages?: number
  cookie?: { get: (url: string) => Promise<string | null> }
  cache?: { set: (key: string, value: string) => Promise<unknown> }
  notify?: (message: string) => unknown
}

export interface SourceContext {
  http: {
    get: (url: string, opts?: HttpOptions) => Promise<HttpResponse>
    head: (url: string, opts?: HttpOptions) => Promise<HttpResponse>
    post: (url: string, opts?: HttpOptions) => Promise<HttpResponse>
  }
  parsePage: (data: string, debugType?: DebugType) => Q
  requestPage: (url: string, options?: HttpOptions & { method?: 'get' | 'post', debugType?: DebugType }) => Promise<{ response: HttpResponse, page: Q }>
  fetchPage: (url: string, debugType?: DebugType) => Promise<Q>
  require: (condition: unknown, field: string, code?: SourceErrorCode) => void
  maxPages: number
  cookie: NonNullable<RuntimeServices['cookie']>
  cache: NonNullable<RuntimeServices['cache']>
  notify: (message: string) => void
}
