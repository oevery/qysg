/** 书源操作读取的 HTTP 响应。 */
export interface HttpResponse {
  /** 本地解码可知时记录；原生未提供时保持未知。 */
  charset?: string
  method: string
  /** 原始响应字节的 Base64 表示。 */
  bodyBase64: string
  headers: Record<string, string[]>
  statusCode: number
  statusMessage: string
  /** 解码后的响应文本。 */
  text: string
}

/** App 原生传输与版本 1 场景使用的响应字段。 */
export type TransportResponse = Omit<HttpResponse, 'text' | 'bodyBase64'> & { data: string, body: string }

/** 传给 transport 的请求选项，URL 和 body 已编码。 */
export interface TransportOptions {
  signal?: AbortSignal
  headers?: Record<string, string>
  /** POST 原始请求体。 */
  body?: string
  /** POST Content-Type，优先于 headers 中的同名字段。 */
  contentType?: string
  /** 请求体含时间戳、随机数等易变字段时，指纹忽略 body；方法、地址和头仍参与匹配。 */
  dynamicBody?: boolean
  /** @defaultValue `true` */
  followRedirects?: boolean
}

type ParameterValue = string | number | boolean | undefined
/** 对象按枚举顺序编码。元组数组可显式保留重复键。省略 `undefined`，空字符串编码为 `key=`。 */
export type HttpParameters = Record<string, ParameterValue> | readonly (readonly [string, ParameterValue])[]

export type HttpHeaders = Record<string, string | undefined>

/** WebView 在书源 HTTPS 同源页面内使用 localStorage Bearer 身份。 */
export interface WebViewSession {
  /** 显式选择的 HTTPS 线路原点，默认使用书源原点。 */
  origin?: string
  /** 相对线路原点的页面路径，或同源 HTTPS 地址。 */
  page: string
  /** localStorage 中保存令牌的键名。 */
  tokenKey: string
  /** native 在同源页面初始化身份，随后由原生 HTTP 发送，禁止跟随重定向。默认由 WebView 发送。 */
  transport?: 'native' | 'webview'
  /** 仅 GET 收到 401 时回退一次普通请求，仍遵循 CookieJar 配置。 */
  retryUnauthorizedAsGuest?: boolean
}

/** 会话请求仅提供状态和文本。 */
export type SessionResponse = Pick<HttpResponse, 'statusCode' | 'text'>

interface BaseOptions {
  /** 名称忽略大小写。undefined 移除客户端默认头。 */
  headers?: HttpHeaders
  /** 在现有查询串之后追加 UTF-8 参数。 */
  query?: HttpParameters
  /** 默认拒绝非 2xx 响应。 */
  throwOnHttpError?: boolean
}

interface NoBody {
  body?: never
  form?: never
  formEncoding?: never
  json?: never
  dynamicBody?: never
}

type PostBody = {
  /** 优先于 headers 中的 Content-Type 和表单、JSON 的默认类型。 */
  contentType?: string
  /** 录制后忽略整个请求体，适用于含时间戳或随机数的 POST。 */
  dynamicBody?: boolean
} & (
  | { body?: string, json?: never, form?: never, formEncoding?: never }
  | { json: unknown, body?: never, form?: never, formEncoding?: never }
  | { form: HttpParameters, formEncoding?: 'utf-8' | 'gbk', body?: never, json?: never }
)

interface NetworkOptions extends BaseOptions {
  /** 默认跟随跳转。关闭后可配合 throwOnHttpError: false 检查 Location。 */
  followRedirects?: boolean
}

/** 旧方法保留请求选项。操作取消通过 runSource 的 signal 控制。 */
interface LegacyOptions extends NetworkOptions {
  /** @deprecated 原生请求不能保证中断。Node 使用 runSource 的 signal。 */
  signal?: AbortSignal
}

export type HttpReadOptions = LegacyOptions & NoBody & {
  /** @deprecated GET/HEAD 通过 headers 指定请求头。 */
  contentType?: string
}
/** 兼容 http.post 和页面 POST 的选项。 */
export type HttpOptions = LegacyOptions & PostBody
type HttpSessionOptions = BaseOptions & NoBody

/** 普通请求默认 GET。POST 可提交 body、json 或 form。 */
export type HttpRequestOptions = NetworkOptions & { session?: never } & (
  | ({ method?: 'GET' | 'HEAD' } & NoBody)
  | ({ method: 'POST' } & PostBody)
)

export type SessionRequestOptions
  = | ({ method?: 'GET' } & HttpSessionOptions)
    | ({ method: 'POST' } & BaseOptions & PostBody)

export interface HttpClientDefaults {
  /** HTTP(S) 接口前缀，路径前导斜杠保留前缀。 */
  baseUrl: string
  headers?: HttpHeaders
  query?: HttpParameters
}

/** 普通客户端配置。绑定会话时由 create 根据 session 推断客户端类型。 */
export type HttpClientOptions = HttpClientDefaults & { session?: never }

interface ClientUrl {
  /** 仅生成请求地址，可用于目录、发现链接和分页模板。 */
  url: (path: string, query?: HttpParameters) => string
}

interface HttpCall {
  /** 单次使用同源 WebView 身份，仅返回状态和文本。 */
  (url: string, options: SessionRequestOptions & { session: WebViewSession }): Promise<SessionResponse>
  /** 默认 GET。非 2xx 默认抛出 SourceError。用 ctx.parseJson 显式解析 JSON 响应。 */
  (url: string, options?: HttpRequestOptions): Promise<HttpResponse>
}

export interface HttpClient extends ClientUrl, HttpCall {}

export interface SessionHttpClient extends ClientUrl {
  /** 缺少身份时 GET 回退普通请求，POST 失败。POST 从不自动重发。 */
  (path: string, options?: SessionRequestOptions & { session?: never }): Promise<SessionResponse>
}

/** 直接请求使用完整地址。客户端在当前操作内复用配置。 */
export interface SourceHttp extends HttpCall {
  /**
   * 创建当前操作内的客户端。普通客户端可按次传 session。绑定后仅支持同源 GET 和 POST，禁止覆盖身份。
   * @example
   * ```ts
   * const api = ctx.http.create({ baseUrl: 'https://example.org/api' })
   * const response = await api('/books', { query: { page: 1 } })
   * ```
   */
  create: {
    (options: HttpClientDefaults & { session: WebViewSession }): SessionHttpClient
    (options: HttpClientOptions): HttpClient
  }
  get: (url: string, options?: HttpReadOptions) => Promise<HttpResponse>
  head: (url: string, options?: HttpReadOptions) => Promise<HttpResponse>
  post: (url: string, options?: HttpOptions) => Promise<HttpResponse>
  /** 兼容同源会话 GET，缺少身份时使用普通 GET。 */
  getWithSession: (url: string, session: WebViewSession, options?: HttpSessionOptions) => Promise<SessionResponse>
}

export type HttpMethod = 'get' | 'head' | 'post'

/** 由 App 或本地环境提供的请求边界。 */
export interface HttpTransport {
  request: (method: HttpMethod, url: string, opts?: TransportOptions) => Promise<TransportResponse | null>
}
