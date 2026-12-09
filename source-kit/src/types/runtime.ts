import type { Q } from './html.ts'
import type { HttpOptions, HttpReadOptions, HttpResponse, HttpTransport, TransportResponse } from './http.ts'
import type { PositionalOperation, SourceMethods } from './source.ts'

/** 显式调试页面类别；列表包含搜索和发现，不从操作名自动推断。 */
export type DebugType = 'list' | 'info' | 'chapter' | 'content'

export type SourceErrorCode = 'transport' | 'response' | 'http' | 'parse' | 'operation' | 'encoding' | 'pagination' | 'budget' | 'mismatch' | 'timeout' | 'cancelled' | 'unsupported' | 'io'

export interface ErrorContext {
  sourceId: string
  operation: keyof SourceMethods | PositionalOperation
  requestId?: number
  statusCode?: number
  field?: string
}

export interface RuntimeServices {
  transport: HttpTransport
  sessionGet?: (url: string, session: WebViewSession) => Promise<SessionTransportResponse | null>
  debug?: (type: DebugType, data: string) => unknown
  document?: Document
  check?: () => void
  maxPages?: number
  browser?: Partial<BrowserService>
  cookie?: Partial<CookieService>
  cache?: {
    get?: (key: string) => Promise<string | null>
    set?: (key: string, value: string) => Promise<unknown>
    remove?: (key: string) => Promise<unknown>
    getLoginInfo?: () => Promise<string | null>
  }
  notify?: (message: string) => unknown
}

/** 在书源站点的页面中使用 localStorage 凭据，请求结果不包含凭据。 */
export interface WebViewSession { page: string, tokenKey: string, retryUnauthorizedAsGuest?: boolean }
export type SessionResponse = Pick<HttpResponse, 'statusCode' | 'text'>
export type SessionTransportResponse = Pick<TransportResponse, 'statusCode' | 'data'>
/** 页面默认使用 GET。提交表单或原始请求体时须指定 `method: 'post'`。 */
export type PageOptions = { debugType?: DebugType } & (
  | ({ method?: 'get' } & HttpReadOptions)
  | ({ method: 'post' } & HttpOptions)
)

/** 原生 WebView 加载与捕获选项。`script`、`html` 和 `body` 缺省时发送空串。 */
export interface WebViewOptions {
  url: string
  script?: string
  html?: string
  body?: string
  headers?: Record<string, string>
  capture?: { kind: 'url' | 'source', pattern: string }
}

export interface BrowserStartOptions {
  url: string
  title: string
  headers?: Record<string, string>
  /** 启用 URL 拦截，需实现 `operations.shouldAllowNavigation`。 */
  intercept?: boolean
}

export interface BrowserService {
  /** 请求系统打开 URL，或以指定 MIME 类型打开。 */
  open: (options: { url: string, mimeType?: string }) => Promise<boolean>
  /** 启动前台浏览器。 */
  start: (options: BrowserStartOptions) => Promise<string>
  /** 加载 App WebView，可执行脚本或捕获地址/页面源码。 */
  load: (options: WebViewOptions) => Promise<string>
}

export interface CookieService {
  /** 读取 URL 对应的 Cookie。 */
  get: (url: string) => Promise<string | null>
  /** 删除 URL 对应的所有 Cookie。 */
  remove: (url: string) => Promise<unknown>
  /** 写入 URL 对应的 Cookie 字符串。 */
  set: (url: string, value: string) => Promise<unknown>
  /** 按名称读写单个 Cookie。 */
  getCookie: (url: string, name: string) => Promise<string | null>
  setCookie: (url: string, name: string, value: string) => Promise<unknown>
}

export interface SourceContext {
  http: {
    get: (url: string, opts?: HttpReadOptions) => Promise<HttpResponse>
    /** 有同源 App 会话时用页面凭据请求。缺少会话时使用普通 GET。 */
    getWithSession: (url: string, session: WebViewSession) => Promise<SessionResponse>
    head: (url: string, opts?: HttpReadOptions) => Promise<HttpResponse>
    post: (url: string, opts?: HttpOptions) => Promise<HttpResponse>
  }
  parsePage: (data: string, debugType?: DebugType) => Q
  /** 请求并解析页面，同时返回响应。默认 GET，非 2xx 默认抛出 `SourceError`。 */
  requestPage: (url: string, options?: PageOptions) => Promise<{ response: HttpResponse, page: Q }>
  /** 请求并解析页面，返回 DOM 查询对象。选项同 `requestPage`。 */
  fetchPage: (url: string, options?: PageOptions) => Promise<Q>
  /** 解析响应文本为未知值。语法错误关联该响应的请求。 */
  parseJson: (response: SessionResponse, field?: string) => unknown
  require: (condition: unknown, field: string, code?: SourceErrorCode) => void
  maxPages: number
  /** App 浏览器。Node 测试可注入服务，缺少对应服务时抛出 `unsupported`。 */
  browser: BrowserService
  /** App Cookie 存储。Node 测试可注入服务，缺少对应服务时抛出 `unsupported`。 */
  cookie: CookieService
  /** App 源内缓存及运行时内存。Node 仍可使用 `memory`，持久化能力需要注入服务。 */
  cache: {
    /** 同一运行时实例的临时数据；书源限制自身键的数量。 */
    memory: Map<string, string>
    get: (key: string) => Promise<string | null>
    set: (key: string, value: string) => Promise<unknown>
    remove: (key: string) => Promise<unknown>
    /** 读取 App 弹窗登录数据。空值返回 `null`，JSON 由源校验字段，非法 JSON 抛出 `parse`。 */
    getLoginInfo: () => Promise<unknown>
  }
  notify: (message: string) => void
}
