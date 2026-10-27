import type { Q } from './html'
import type { DebugType, HttpOptions, HttpResponse, HttpTransport } from './http'
import type { SourceDefinition, SourceMethods } from './source'
import { EncodingError } from './encoding'
import { q, sanitizeHtml } from './html'

export interface ErrorContext {
  sourceId: string
  operation: keyof SourceMethods
  requestId?: number
  statusCode?: number
  field?: string
}

export class SourceError extends Error {
  constructor(
    readonly code: 'transport' | 'response' | 'http' | 'parse' | 'operation' | 'encoding' | 'pagination' | 'budget' | 'mismatch' | 'timeout' | 'cancelled' | 'unsupported' | 'io',
    readonly context: ErrorContext,
    cause?: unknown,
  ) {
    super(code, { cause })
    this.name = 'SourceError'
  }

  /** 不输出原生异常、URL、正文或 headers，避免诊断泄露凭据。 */
  diagnostic() {
    return { code: this.code, ...this.context }
  }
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
  fetchPage: (url: string, debugType?: DebugType) => Promise<Q>
  require: (condition: unknown, field: string, code?: SourceError['code']) => void
  maxPages: number
  cookie: NonNullable<RuntimeServices['cookie']>
  cache: NonNullable<RuntimeServices['cache']>
  notify: (message: string) => void
}

/** 每次调用拥有独立上下文；并发操作不共享当前操作或最后请求。 */
export function createRuntime(source: SourceDefinition, services: RuntimeServices) {
  let requestSequence = 0
  return {
    async execute<K extends keyof SourceMethods>(
      operation: K,
      ...args: Parameters<SourceMethods[K]>
    ): Promise<Awaited<ReturnType<SourceMethods[K]>>> {
      const context: ErrorContext = { sourceId: source.id, operation }
      const request = async (method: 'get' | 'head' | 'post', url: string, opts?: HttpOptions) => {
        services.check?.()
        const requestContext = { ...context, requestId: ++requestSequence }
        context.requestId = requestContext.requestId
        let result: HttpResponse | null
        try {
          result = await services.transport.request(method, url, opts)
        }
        catch (cause) {
          if (cause instanceof SourceError)
            throw new SourceError(cause.code, { ...requestContext, field: cause.context.field }, cause)
          if (cause instanceof EncodingError)
            throw new SourceError('encoding', { ...requestContext, field: 'response.charset' }, cause)
          throw new SourceError('transport', requestContext, cause)
        }
        services.check?.()
        if (!result || typeof result.data !== 'string' || !Number.isInteger(result.statusCode))
          throw new SourceError('response', requestContext)
        if (result.statusCode < 200 || result.statusCode >= 300)
          throw new SourceError('http', { ...requestContext, statusCode: result.statusCode })
        return result
      }
      const ctx: SourceContext = {
        http: {
          get: (url, opts) => request('get', url, opts),
          head: (url, opts) => request('head', url, opts),
          post: (url, opts) => request('post', url, opts),
        },
        parsePage(data, debugType) {
          services.check?.()
          if (debugType !== undefined)
            services.debug?.(debugType, data)
          return q(sanitizeHtml(data), services.document)
        },
        async fetchPage(url, debugType) {
          return ctx.parsePage((await ctx.http.get(url)).data, debugType)
        },
        require(condition, field, code = 'parse') {
          services.check?.()
          if (!condition)
            throw new SourceError(code, { ...context, field })
        },
        maxPages: services.maxPages ?? 100,
        cookie: services.cookie ?? { async get() { throw new SourceError('unsupported', { ...context, field: 'cookie' }) } },
        cache: services.cache ?? { async set() { throw new SourceError('unsupported', { ...context, field: 'cache' }) } },
        notify(message) { services.notify?.(message) },
      }
      try {
        services.check?.()
        // 仅在动态分派处收窄：operation、参数和返回值由同一个 K 约束。
        const method = source.operations[operation] as ((ctx: SourceContext, ...args: Parameters<SourceMethods[K]>) => ReturnType<SourceMethods[K]>) | undefined
        if (!method)
          throw new SourceError('operation', context)
        const result = await method(ctx, ...args)
        services.check?.()
        return result
      }
      catch (cause) {
        if (cause instanceof SourceError)
          throw cause
        if (cause instanceof EncodingError)
          throw new SourceError('encoding', { ...context, field: 'input.encoding' }, cause)
        throw new SourceError('parse', { ...context }, cause)
      }
    },
  }
}
