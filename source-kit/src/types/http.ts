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
  /** @defaultValue `true` */
  followRedirects?: boolean
}

type ParameterValue = string | number | boolean | undefined
/** 对象按枚举顺序编码。元组数组可显式保留重复键。省略 `undefined`，空字符串编码为 `key=`。 */
export type HttpParameters = Record<string, ParameterValue> | readonly (readonly [string, ParameterValue])[]

type RequestOptions = Omit<TransportOptions, 'body'> & {
  /** 追加到现有查询串，既有查询字节保持原样。新字段按 UTF-8 编码。 */
  query?: HttpParameters
  /**
   * 是否拒绝非 2xx 响应。关闭后仍会报告传输失败和无效响应。
   * @defaultValue `true`
   */
  throwOnHttpError?: boolean
}

/** GET 和 HEAD 的请求选项。可追加查询参数。 */
export type HttpReadOptions = RequestOptions & { body?: never, form?: never, formEncoding?: never }

/** POST 的请求选项。原始请求体和需要编码的表单互斥。 */
export type HttpOptions = RequestOptions & ({ body?: string, form?: never, formEncoding?: never } | {
  body?: never
  form: HttpParameters
  /** @defaultValue `'utf-8'` */
  formEncoding?: 'utf-8' | 'gbk'
})

export type HttpMethod = 'get' | 'head' | 'post'

/** 由 App 或本地环境提供的请求边界。 */
export interface HttpTransport {
  request: (method: HttpMethod, url: string, opts?: TransportOptions) => Promise<TransportResponse | null>
}
