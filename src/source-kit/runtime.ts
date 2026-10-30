import type { HttpOptions, HttpResponse } from '#src/types/http'
import type { ErrorContext, RuntimeServices, SourceContext } from '#src/types/runtime'
import type { SourceDefinition, SourceMethods } from '#src/types/source'
import { EncodingError, SourceError } from './errors'
import { q, sanitizeHtml } from './html'

/** 每次调用拥有独立上下文；并发操作不共享当前操作或最后请求。 */
export function createRuntime(source: SourceDefinition, services: RuntimeServices) {
  let requestSequence = 0
  return {
    async execute<K extends keyof SourceMethods>(
      operation: K,
      ...args: Parameters<SourceMethods[K]>
    ): Promise<Awaited<ReturnType<SourceMethods[K]>>> {
      const context: ErrorContext = { sourceId: source.id, operation }
      const service = async <T>(field: string, invoke: (() => Promise<T>) | undefined): Promise<T> => {
        services.check?.()
        if (!invoke)
          throw new SourceError('unsupported', { ...context, field })
        try {
          const result = await invoke()
          services.check?.()
          return result
        }
        catch (cause) {
          if (cause instanceof SourceError)
            throw cause
          throw new SourceError('transport', { ...context, field }, cause)
        }
      }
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
        async requestPage(url, options = {}) {
          const { method = 'get', debugType, ...httpOptions } = options
          const response = await ctx.http[method](url, httpOptions)
          return { response, page: ctx.parsePage(response.data, debugType) }
        },
        async fetchPage(url, debugType) {
          return (await ctx.requestPage(url, { debugType })).page
        },
        require(condition, field, code = 'parse') {
          services.check?.()
          if (!condition)
            throw new SourceError(code, { ...context, field })
        },
        maxPages: services.maxPages ?? 100,
        cookie: { get: url => service('cookie', services.cookie ? () => services.cookie!.get(url) : undefined) },
        cache: { set: (key, value) => service('cache', services.cache ? () => services.cache!.set(key, value) : undefined) },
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
