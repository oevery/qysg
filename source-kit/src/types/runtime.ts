import type { PageQuery } from './html.ts'
import type { HttpOptions, HttpReadOptions, HttpRequestOptions, HttpResponse, HttpTransport, SessionResponse, SourceHttp, TransportOptions, TransportResponse, WebViewSession } from './http.ts'
import type { PositionalOperation, SourceMethods } from './source.ts'

/** 显式调试页面类别；列表包含搜索和发现，不从操作名自动推断。 */
export type DebugType = 'list' | 'info' | 'chapter' | 'content'

export type SearchType = 'all' | 'novel' | 'audio' | 'comic'

export type SourceErrorCode = 'transport' | 'response' | 'http' | 'parse' | 'operation' | 'encoding' | 'pagination' | 'budget' | 'mismatch' | 'timeout' | 'cancelled' | 'unsupported' | 'io'

export type ContentFailure = 'container-missing' | 'empty' | 'empty-after-filter' | 'notice' | 'page-notice'

export type ReplayMismatch = 'unexpected-request' | 'unconsumed-request' | 'transport-mismatch' | 'method-mismatch' | 'address-mismatch' | 'fingerprint-mismatch'

export interface ErrorContext {
  reason?: ContentFailure | ReplayMismatch
  sourceId: string
  operation: keyof SourceMethods | PositionalOperation | 'action'
  requestId?: number
  statusCode?: number
  field?: string
}

export interface PageRequest {
  title: string
  input?: unknown
  theme?: { mode?: 'auto' | 'light' | 'dark' }
}

export interface FullscreenPage {
  id: string
  openedAt: number
}

export type PageTarget = 'sheet' | FullscreenPage

export interface ContentStats {
  visited: number
  excluded: number
  skipped: number
  adText: number
  images: number
  clones: number
}

/** 每次本地执行独立收集的聚合计数和毫秒耗时。 */
export interface RuntimeProfile {
  durationMs: number
  discovery?: { bytes: number, pages: number, pageBytes: number }
  http: { requests: number, peak: number, ms: number, responseBytes: number }
  dom: { parses: number, clones: number, ms: number }
  content: ContentStats & { html: number, plain: number, ms: number }
  store: { created: number, hits: number, joined: number }
  cache: { reads: number, writes: number, removals: number }
}

export interface RuntimeServices {
  renderPage?: (name: string, options: PageRequest, target?: PageTarget) => string
  transport: HttpTransport
  sessionRequest?: (method: 'get' | 'post', url: string, session: WebViewSession, options: TransportOptions) => Promise<SessionTransportResponse | null>
  sessionGet?: (url: string, session: WebViewSession, headers?: Record<string, string>) => Promise<SessionTransportResponse | null>
  debug?: (type: DebugType, data: string) => unknown
  document?: Document
  /** 供宿主在操作截止时关联当前回调仍在等待的 HTTP 请求。 */
  pendingRequests?: Set<number>
  check?: () => void
  /** 让跨回调共享的任务在发起者离开时也能释放。 */
  wait?: <T>(pending: Promise<T>) => Promise<T>
  profile?: RuntimeProfile
  maxPages?: number
  getSearchType?: () => Promise<SearchType>
  screenWidth?: () => Promise<number | undefined>
  browser?: Partial<Omit<BrowserService, 'startHtml'>> & {
    startHtml?: (options: { title: string, html: string, fullscreen?: FullscreenPage }) => Promise<string>
  }
  cookie?: Partial<CookieService>
  cache?: {
    get?: (key: string) => Promise<string | null>
    set?: (key: string, value: string) => Promise<unknown>
    remove?: (key: string) => Promise<unknown>
    /** Store 与设置提供提交前的原值，供有异步原生写入的宿主处理未确认的提交。 */
    commit?: (key: string, value: string | null, before: string | null) => Promise<unknown>
    getLoginInfo?: () => Promise<string | null>
  }
  notify?: (message: string) => unknown
  refreshExplore?: () => Promise<void>
  /** 仅供缺少 GBK 解码器的 App 编码表单字段。 */
  encodeGbkField?: (value: string) => Promise<string>
}

export type SessionTransportResponse = Pick<TransportResponse, 'statusCode' | 'data'>
/** 页面复用 HTTP 的 GET 和 POST 选项，默认 GET。兼容旧写法 get、post。 */
export type PageOptions = { debugType?: DebugType, session?: never } & (
  | (HttpRequestOptions & { method?: 'GET' | 'POST' })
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

/** HTML 模式以 url 为基址，脚本在独立页面中运行。 */
export interface SheetOptions {
  url: string
  title: string
  html?: string
}

export interface BrowserService {
  /** 打开半屏网页，原生不返回页面数据。 */
  sheet: (options: SheetOptions) => Promise<void>
  /** 请求系统打开 URL，或以指定 MIME 类型打开。 */
  open: (options: { url: string, mimeType?: string }) => Promise<boolean>
  /** 启动前台浏览器。 */
  start: (options: BrowserStartOptions) => Promise<string>
  /** 打开内置 HTML，确认后返回页面内容。 */
  startHtml: (options: { title: string, html: string }) => Promise<string>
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

export interface CacheService {
  /** 同一运行时实例的临时数据；书源限制自身键的数量。 */
  memory: Map<string, string>
  get: (key: string) => Promise<string | null>
  set: (key: string, value: string) => Promise<unknown>
  remove: (key: string) => Promise<unknown>
  /** 读取 App 弹窗登录数据。空值返回 `null`，JSON 由源校验字段，非法 JSON 抛出 `parse`。 */
  getLoginInfo: () => Promise<unknown>
}

export interface SourceContext<PageName extends string = string> {
  /** 直接请求完整地址，或用 create 绑定 API 前缀与会话。 */
  http: SourceHttp
  /** 使用当前操作的 DOM 解析，移除 script 和 style。 */
  parsePage: (data: string, debugType?: DebugType) => PageQuery
  /** 响应到达即输出指定调试原文，首次读取 page 时解析一次。 */
  requestPage: (url: string, options?: PageOptions) => Promise<{ response: HttpResponse, readonly page: PageQuery }>
  /** 请求并解析页面，返回 DOM 查询对象。选项同 `requestPage`。 */
  fetchPage: (url: string, options?: PageOptions) => Promise<PageQuery>
  /** 解析响应文本为未知值。语法错误关联该响应的请求。 */
  parseJson: (response: SessionResponse, field?: string) => unknown
  /**
   * 条件为假时抛出 SourceError，默认类别为 parse。field 使用稳定标识，如 book.name。
   * 并发校验时传入原响应以关联请求，例如 ctx.require(valid, 'book.id', 'parse', response)。
   */
  require: (condition: unknown, field: string, code?: SourceErrorCode, response?: SessionResponse, reason?: ContentFailure) => void
  /** 按输入顺序分批启动任务并保序返回。默认每批 3 个，失败后停止派发。 */
  parallel: <T, R>(items: readonly T[], run: (item: T, index: number) => R | Promise<R>, options?: { concurrency?: number }) => Promise<R[]>
  maxPages: number
  /** 未声明 getSearchFilter 的单源搜索可读取原生分类。其他环境或读取失败时返回 all。 */
  getSearchType: () => Promise<SearchType>
  /** App 屏幕宽度，用于生成正文图片。环境未提供时返回 undefined。 */
  screenWidth: () => Promise<number | undefined>
  /** 已声明的独立页面。 */
  page: {
    // 方法签名允许已声明页面的上下文传给通用 SourceContext 助手，运行时再核对页面表。
    /** 生成独立页面的 Base64 data URL，可交给 find.webview 直开。 */
    // eslint-disable-next-line ts/method-signature-style
    url(name: PageName, options: PageRequest): string
    // eslint-disable-next-line ts/method-signature-style
    open(name: PageName, options: PageRequest): ReturnType<BrowserService['startHtml']>
    // eslint-disable-next-line ts/method-signature-style
    sheet(name: PageName, options: PageRequest & { url: string }): ReturnType<BrowserService['sheet']>
  }
  /** App 浏览器。Node 测试可注入服务，缺少对应服务时抛出 `unsupported`。 */
  browser: BrowserService
  /** App Cookie 存储。Node 测试可注入服务，缺少对应服务时抛出 `unsupported`。 */
  cookie: CookieService
  /** App 源内缓存及运行时内存。Node 仍可使用 `memory`，持久化能力需要注入服务。 */
  cache: CacheService
  /** 请求 App 刷新发现菜单。当前分类列表可能需要读者手动刷新。 */
  refreshExplore: () => Promise<void>
  notify: (message: string) => void
}
