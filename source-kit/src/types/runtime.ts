import type { Q } from './html.ts'
import type { HttpOptions, HttpResponse, HttpTransport } from './http.ts'
import type { SourceMethods } from './source.ts'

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
  sessionGet?: (url: string, session: WebViewSession) => Promise<SessionResponse | null>
  debug?: (type: DebugType, data: string) => unknown
  document?: Document
  check?: () => void
  maxPages?: number
  cookie?: { get: (url: string) => Promise<string | null> }
  cache?: {
    get?: (key: string) => Promise<string | null>
    set: (key: string, value: string) => Promise<unknown>
  }
  notify?: (message: string) => unknown
}

/** 在书源站点的页面中使用 localStorage 凭据，请求结果不包含凭据。 */
export interface WebViewSession { page: string, tokenKey: string, retryUnauthorizedAsGuest?: boolean }
export type SessionResponse = Pick<HttpResponse, 'statusCode' | 'data'>

export interface SourceContext {
  http: {
    get: (url: string, opts?: HttpOptions) => Promise<HttpResponse>
    getWithSession: (url: string, session: WebViewSession) => Promise<SessionResponse>
    head: (url: string, opts?: HttpOptions) => Promise<HttpResponse>
    post: (url: string, opts?: HttpOptions) => Promise<HttpResponse>
  }
  parsePage: (data: string, debugType?: DebugType) => Q
  requestPage: (url: string, options?: HttpOptions & { method?: 'get' | 'post', debugType?: DebugType }) => Promise<{ response: HttpResponse, page: Q }>
  fetchPage: (url: string, debugType?: DebugType) => Promise<Q>
  require: (condition: unknown, field: string, code?: SourceErrorCode) => void
  maxPages: number
  cookie: NonNullable<RuntimeServices['cookie']>
  cache: {
    /** 同一运行时实例的临时数据；书源限制自身键的数量。 */
    memory: Map<string, string>
    get: (key: string) => Promise<string | null>
    set: (key: string, value: string) => Promise<unknown>
  }
  notify: (message: string) => void
}
