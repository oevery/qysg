import type { HttpOptions, HttpResponse } from '../types/http.ts'
import type { ErrorContext, RuntimeServices, SessionResponse, SourceContext } from '../types/runtime.ts'
import type { SourceDefinition, SourceMethods } from '../types/source.ts'
import { EncodingError, SourceError } from './errors.ts'
import { q, sanitizeHtml } from './html.ts'

/** 每次调用拥有独立上下文；并发操作不共享当前操作或最后请求。 */
export function createRuntime(source: SourceDefinition, services: RuntimeServices) {
  const memory = new Map<string, string>()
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
      const checkedRequest = async <T extends SessionResponse>(send: () => Promise<T | null>) => {
        services.check?.()
        const requestContext = { ...context, requestId: ++requestSequence }
        context.requestId = requestContext.requestId
        let result: T | null
        try {
          result = await send()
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
      const request = (method: 'get' | 'head' | 'post', url: string, opts?: HttpOptions) =>
        checkedRequest<HttpResponse>(() => services.transport.request(method, url, opts))
      const ctx: SourceContext = {
        http: {
          get: (url, opts) => request('get', url, opts),
          getWithSession: (url, session) => checkedRequest(async () => {
            const result = await services.sessionGet?.(url, session)
            if (result && !(result.statusCode === 401 && session.retryUnauthorizedAsGuest))
              return result
            services.check?.()
            return services.transport.request('get', url)
          }),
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
        cache: {
          memory,
          get: key => service('cache', services.cache?.get ? () => services.cache!.get!(key) : undefined),
          set: (key, value) => service('cache', services.cache ? () => services.cache!.set(key, value) : undefined),
        },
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
