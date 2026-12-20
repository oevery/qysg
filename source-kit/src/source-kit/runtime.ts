import type { HttpMethod, HttpOptions, HttpResponse, SessionResponse, TransportResponse } from '../types/http.ts'
import type { ErrorContext, RuntimeServices, SessionTransportResponse, SourceContext } from '../types/runtime.ts'
import type { SourceDefinition, SourceMethods } from '../types/source.ts'
import { EncodingError, SourceError } from './errors.ts'
import { q, sanitizeHtml } from './html.ts'
import { createHttp } from './http-client.ts'
import { prepareRequest, RequestOptionsError } from './http.ts'

function toHttpResponse({ data, body, ...metadata }: TransportResponse): HttpResponse | undefined {
  const { headers, method, statusMessage, charset } = metadata
  if (typeof body !== 'string' || typeof method !== 'string' || typeof statusMessage !== 'string'
    || (charset !== undefined && typeof charset !== 'string')
    || !headers || typeof headers !== 'object' || Array.isArray(headers)
    || Object.values(headers).some(values => !Array.isArray(values) || values.some(value => typeof value !== 'string'))) {
    return undefined
  }
  return { ...metadata, text: data, bodyBase64: body }
}

function toSessionResponse({ data, statusCode }: SessionTransportResponse): SessionResponse {
  return { text: data, statusCode }
}

/** 每次调用拥有独立上下文；并发操作不共享当前操作或最后请求。 */
export function createRuntime(source: SourceDefinition, services: RuntimeServices) {
  const memory = new Map<string, string>()
  let requestSequence = 0
  const { browser, cache, cookie } = services
  const runner = {
    async invoke<T>(operation: ErrorContext['operation'], run: (ctx: SourceContext) => T): Promise<Awaited<T>> {
      const context: ErrorContext = { sourceId: source.id, operation }
      const responseContexts = new WeakMap<SessionResponse, ErrorContext>()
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
      const checkedRequest = async <T extends SessionTransportResponse, R extends SessionResponse>(
        send: () => Promise<T | null>,
        convert: (response: T) => R | undefined,
        throwOnHttpError = true,
      ) => {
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
        if (!result)
          throw new SourceError('response', { ...requestContext, field: 'response.empty' })
        if (typeof result.data !== 'string')
          throw new SourceError('response', { ...requestContext, field: 'response.data' })
        if (!Number.isInteger(result.statusCode) || result.statusCode < 100 || result.statusCode > 599)
          throw new SourceError('response', { ...requestContext, field: 'response.status' })
        const response = convert(result)
        if (!response)
          throw new SourceError('response', { ...requestContext, field: 'response.metadata' })
        if (throwOnHttpError && (result.statusCode < 200 || result.statusCode >= 300))
          throw new SourceError('http', { ...requestContext, statusCode: result.statusCode })
        responseContexts.set(response, requestContext)
        return response
      }
      const prepare = (method: HttpMethod, url: string, opts: HttpOptions = {}) => {
        services.check?.()
        if (opts.signal?.aborted)
          throw new SourceError('cancelled', { ...context, field: 'request.signal' })
        try {
          return prepareRequest(method, url, opts)
        }
        catch (cause) {
          if (cause instanceof RequestOptionsError)
            throw new SourceError('operation', { sourceId: source.id, operation, field: cause.field }, cause)
          if (cause instanceof EncodingError)
            throw new SourceError('encoding', { sourceId: source.id, operation, field: 'input.encoding' }, cause)
          throw cause
        }
      }
      const request = async (method: HttpMethod, url: string, opts?: HttpOptions) => {
        const prepared = prepare(method, url, opts)
        return checkedRequest(
          () => services.transport.request(method, prepared.url, prepared.transport),
          toHttpResponse,
          prepared.throwOnHttpError,
        )
      }
      const ctx: SourceContext = {
        http: createHttp(request, async (method, url, session, opts) => {
          const prepared = prepare(method, url, opts)
          const { transport, url: target } = prepared
          const origin = new URL(source.url).origin
          const page = new URL(session.page, origin)
          if (page.protocol !== 'https:' || page.origin !== origin || new URL(target).origin !== origin)
            throw new SourceError('operation', { ...context, field: 'session.origin' })
          if (transport.headers)
            delete transport.headers.authorization
          return checkedRequest(async () => {
            const result = services.sessionRequest
              ? await services.sessionRequest(method, target, session, transport)
              : method === 'get' && await services.sessionGet?.(target, session, transport.headers)
            if (result && !(method === 'get' && result.statusCode === 401 && session.retryUnauthorizedAsGuest))
              return result
            if (method === 'post')
              throw new SourceError('unsupported', { ...context, field: 'session.required' })
            services.check?.()
            return services.transport.request('get', target, transport.headers
              ? { headers: transport.headers }
              : undefined)
          }, toSessionResponse, prepared.throwOnHttpError)
        }),
        parsePage(data, debugType) {
          services.check?.()
          if (debugType !== undefined)
            services.debug?.(debugType, data)
          return q(sanitizeHtml(data), services.document)
        },
        async requestPage(url, options = {}) {
          const { method = 'GET', debugType, session, ...opts } = options
          if (session !== undefined)
            throw new SourceError('operation', { ...context, field: 'request.session' })
          const verb = method === 'GET'
            ? 'get'
            : method === 'POST'
              ? 'post'
              : method
          if (verb !== 'get' && verb !== 'post')
            throw new SourceError('operation', { ...context, field: 'request.method' })
          const response = await request(verb, url, opts)
          return {
            response,
            page: ctx.parsePage(response.text, debugType),
          }
        },
        async fetchPage(url, options) {
          return (await ctx.requestPage(url, options)).page
        },
        parseJson(response, field = 'response.json') {
          services.check?.()
          try {
            return JSON.parse(response.text)
          }
          catch (cause) {
            throw new SourceError('parse', {
              ...(responseContexts.get(response) ?? { sourceId: source.id, operation }),
              field,
            }, cause)
          }
        },
        require(condition, field, code = 'parse', response) {
          services.check?.()
          if (!condition) {
            const origin = response
              ? responseContexts.get(response)
              : context
            throw new SourceError(code, {
              ...(origin ?? { sourceId: source.id, operation }),
              field,
            })
          }
        },
        maxPages: services.maxPages ?? 100,
        screenWidth: () => services.screenWidth
          ? service('screenWidth', services.screenWidth)
          : Promise.resolve(undefined),
        browser: {
          sheet: options => service('browser.sheet', browser?.sheet?.bind(browser, options)),
          open: options => service('browser.open', browser?.open?.bind(browser, options)),
          start: options => service('browser.start', browser?.start
            ? () => {
                ctx.require(!options.intercept || typeof source.operations.shouldAllowNavigation === 'function', 'operations.shouldAllowNavigation', 'unsupported')
                return browser.start!(options)
              }
            : undefined),
          load: options => service('browser.load', browser?.load?.bind(browser, options)),
        },
        cookie: {
          get: url => service('cookie', cookie?.get?.bind(cookie, url)),
          remove: url => service('cookie.remove', cookie?.remove?.bind(cookie, url)),
          set: (url, value) => service('cookie.set', cookie?.set?.bind(cookie, url, value)),
          getCookie: (url, name) => service('cookie.getCookie', cookie?.getCookie?.bind(cookie, url, name)),
          setCookie: (url, name, value) => service('cookie.setCookie', cookie?.setCookie?.bind(cookie, url, name, value)),
        },
        cache: {
          memory,
          get: key => service('cache', cache?.get?.bind(cache, key)),
          set: (key, value) => service('cache', cache?.set?.bind(cache, key, value)),
          remove: key => service('cache.remove', cache?.remove?.bind(cache, key)),
          async getLoginInfo() {
            const field = 'cache.getLoginInfo'
            const value = await service<string | null>(field, cache?.getLoginInfo?.bind(cache))
            if (value == null || value === '')
              return null
            if (typeof value !== 'string')
              throw new SourceError('response', { ...context, field })
            try {
              return JSON.parse(value)
            }
            catch {
              throw new SourceError('parse', { ...context, field })
            }
          },
        },
        notify(message) { services.notify?.(message) },
      }
      try {
        services.check?.()
        const result = await run(ctx)
        services.check?.()
        return result
      }
      catch (cause) {
        if (cause instanceof SourceError)
          throw cause
        if (cause instanceof RequestOptionsError)
          throw new SourceError('operation', { ...context, field: cause.field }, cause)
        if (cause instanceof EncodingError)
          throw new SourceError('encoding', { ...context, field: 'input.encoding' }, cause)
        throw new SourceError('parse', { ...context }, cause)
      }
    },
  }
  return {
    async execute<K extends keyof SourceMethods>(operation: K, ...args: Parameters<SourceMethods[K]>): Promise<Awaited<ReturnType<SourceMethods[K]>>> {
      return runner.invoke(operation, (ctx) => {
        // 仅在动态分派处收窄：operation、参数和返回值由同一个 K 约束。
        const method = source.operations[operation] as ((ctx: SourceContext, ...args: Parameters<SourceMethods[K]>) => ReturnType<SourceMethods[K]>) | undefined
        if (!method)
          throw new SourceError('operation', { sourceId: source.id, operation })
        return method(ctx, ...args)
      })
    },
    async action(name: string, input: string) {
      const actions = source.actions
      if (!actions || !Object.hasOwn(actions, name))
        throw new SourceError('operation', { sourceId: source.id, operation: 'action' })
      await runner.invoke('action', ctx => actions[name](ctx, input))
    },
  }
}
