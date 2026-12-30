import type { HttpMethod, HttpOptions, HttpResponse, SessionResponse, TransportResponse } from '../types/http.ts'
import type { ErrorContext, PageRequest, PageTarget, RuntimeServices, SessionTransportResponse, SourceContext } from '../types/runtime.ts'
import type { SourceDefinition, SourceMethods } from '../types/source.ts'
import { encodeBase64, encodeUtf8 } from './encoding.ts'
import { EncodingError, SourceError } from './errors.ts'
import { parseHtml } from './html.ts'
import { createHttp } from './http-client.ts'
import { prepareRequest, RequestOptionsError } from './http.ts'
import { cacheOperations, now, profiles } from './operation.ts'

function toHttpResponse({ data, body, ...metadata }: TransportResponse): HttpResponse | undefined {
  const { headers, method, statusMessage, charset } = metadata
  if (typeof body !== 'string' || typeof method !== 'string' || typeof statusMessage !== 'string'
    || (charset !== undefined && typeof charset !== 'string')
    || !headers || typeof headers !== 'object' || Array.isArray(headers)
    || Object.values(headers).some(values => !Array.isArray(values) || values.some(value => typeof value !== 'string'))) {
    return undefined
  }
  // 同一个原生响应可交付给多个调用方，响应头也要独立。
  const ownHeaders = Object.fromEntries(Object.entries(headers).map(([name, values]) => [
    name,
    [...values],
  ]))
  return {
    ...metadata,
    headers: ownHeaders,
    text: data,
    bodyBase64: body,
  }
}

function toSessionResponse({ data, statusCode }: SessionTransportResponse): SessionResponse {
  return { text: data, statusCode }
}

/** 每次调用拥有独立上下文；并发操作不共享当前操作或最后请求。 */
export function createRuntime(source: SourceDefinition, services: RuntimeServices, state = {
  memory: new Map<string, string>(),
  requestSequence: 0,
}) {
  const { memory } = state
  const { browser, cache, cookie, profile } = services
  const runner = {
    async invoke<T>(operation: ErrorContext['operation'], run: (ctx: SourceContext) => T, searchEnv?: string): Promise<Awaited<T>> {
      const context: ErrorContext = { sourceId: source.id, operation }
      const responseContexts = new WeakMap<SessionResponse, ErrorContext>()
      const invokeService = async <T>(field: string, invoke: (() => Promise<T>) | undefined): Promise<T> => {
        services.check?.()
        if (!invoke)
          throw new SourceError('unsupported', { ...context, field })
        try {
          return await invoke()
        }
        catch (cause) {
          if (cause instanceof SourceError)
            throw cause
          throw new SourceError('transport', { ...context, field }, cause)
        }
      }
      const service = async <T>(field: string, invoke: (() => Promise<T>) | undefined) => {
        const result = await invokeService(field, invoke)
        services.check?.()
        return result
      }
      // 宿主确认即为提交点，回调后续结束不撤销已确认的写入。
      const writeCache = (value: string | null, send: (() => Promise<unknown>) | undefined) => {
        const remove = value === null
        if (profile && send)
          profile.cache[remove ? 'removals' : 'writes']++
        return invokeService(remove ? 'cache.remove' : 'cache', send)
      }
      const checkedRequest = async <T extends SessionTransportResponse, R extends SessionResponse>(
        send: () => Promise<T | null>,
        convert: (response: T) => R | undefined,
        throwOnHttpError = true,
      ) => {
        services.check?.()
        const requestContext = { ...context, requestId: ++state.requestSequence }
        context.requestId = requestContext.requestId
        services.pendingRequests?.add(requestContext.requestId)
        let result: T | null
        try {
          result = await send()
        }
        catch (cause) {
          if (cause instanceof SourceError) {
            // 场景序号包含 WebView 交换，HTTP 计数器只记录 HTTP 请求。
            if (cause.context.field === 'scenario.requests')
              throw cause
            throw new SourceError(cause.code, { ...requestContext, field: cause.context.field, reason: cause.context.reason }, cause)
          }
          if (cause instanceof EncodingError)
            throw new SourceError('encoding', { ...requestContext, field: 'response.charset' }, cause)
          throw new SourceError('transport', requestContext, cause)
        }
        finally {
          services.pendingRequests?.delete(requestContext.requestId)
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
      type PreparedRequest = Awaited<ReturnType<typeof prepareRequest>>
      const withPreparedRequest = async <T>(
        method: HttpMethod,
        url: string,
        opts: HttpOptions = {},
        send: (prepared: PreparedRequest) => Promise<T>,
      ) => {
        services.check?.()
        // 准备阶段尚未分配请求编号，不能沿用上一次请求的上下文。
        const input = { sourceId: source.id, operation }
        const checkSignal = () => {
          if (opts.signal?.aborted)
            throw new SourceError('cancelled', { ...input, field: 'request.signal' })
        }
        checkSignal()
        let prepared: ReturnType<typeof prepareRequest> | undefined
        try {
          prepared = prepareRequest(method, url, opts, services.encodeGbkField)
          // 普通请求同步进入传输层，仅原生 GBK 需要等待。
          if (prepared instanceof Promise)
            prepared = await prepared
        }
        catch (cause) {
          if (cause instanceof RequestOptionsError)
            throw new SourceError('operation', { ...input, field: cause.field }, cause)
          if (cause instanceof EncodingError)
            throw new SourceError('encoding', { ...input, field: 'input.encoding' }, cause)
          if (prepared)
            throw new SourceError('transport', { ...input, field: 'request.form' }, cause)
          throw cause
        }
        checkSignal()
        return send(prepared)
      }
      const request = (method: HttpMethod, url: string, opts?: HttpOptions) =>
        withPreparedRequest(method, url, opts, prepared => checkedRequest(
          () => services.transport.request(method, prepared.url, prepared.transport),
          toHttpResponse,
          prepared.throwOnHttpError,
        ))
      function pageHtml(name: string, options: PageRequest, target?: PageTarget) {
        if (!source.pages || !Object.hasOwn(source.pages, name))
          throw new SourceError('unsupported', { ...context, field: 'page.unregistered' })
        if (!services.renderPage)
          throw new SourceError('unsupported', { ...context, field: 'page' })
        return services.renderPage(name, options, target)
      }
      const ctx: SourceContext = {
        page: {
          url(name, options) {
            const bytes = encodeUtf8(pageHtml(name, options))
            return `data:text/html;base64,${encodeBase64(bytes)}`
          },
          open(name, options) {
            const openedAt = Date.now()
            const fullscreen = { id: `${openedAt}-${Math.random().toString(36).slice(2)}`, openedAt }
            const page = {
              title: options.title,
              html: pageHtml(name, options, fullscreen),
              fullscreen,
            }
            return ctx.browser.startHtml(page)
          },
          sheet: (name, options) => ctx.browser.sheet({
            url: options.url,
            title: options.title,
            html: pageHtml(name, options, 'sheet'),
          }),
        },
        http: createHttp(request, (method, url, session, opts) => withPreparedRequest(method, url, opts, (prepared) => {
          const { transport, url: target } = prepared
          const origin = session.origin ?? new URL(source.url).origin
          const page = new URL(session.page, origin)
          if (page.protocol !== 'https:' || page.origin !== origin || new URL(target).origin !== origin)
            throw new SourceError('operation', { ...context, field: 'session.origin' })
          if (session.transport === 'native')
            transport.followRedirects = false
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
            const { headers } = transport
            if (session.transport === 'native' || (session.origin && headers && Object.keys(headers).length))
              return services.transport.request('get', target, { headers, followRedirects: false })
            return services.transport.request('get', target, headers
              ? { headers }
              : undefined)
          }, toSessionResponse, prepared.throwOnHttpError)
        })),
        parsePage(data, debugType) {
          services.check?.()
          if (debugType !== undefined)
            services.debug?.(debugType, data)
          const start = profile && now()
          const page = parseHtml(data, services.document, profile)
          if (profile && start !== undefined) {
            profile.dom.parses++
            profile.dom.ms += now() - start
          }
          return page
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
          const { text } = response
          if (debugType !== undefined)
            services.debug?.(debugType, text)
          let page: ReturnType<typeof ctx.parsePage> | undefined
          return {
            response,
            get page() {
              return page ??= ctx.parsePage(text)
            },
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
        require(condition, field, code = 'parse', response, reason) {
          services.check?.()
          if (!condition) {
            const origin = response
              ? responseContexts.get(response)
              : context
            throw new SourceError(code, {
              ...(origin ?? { sourceId: source.id, operation }),
              ...(reason && { reason }),
              ...(code === 'http' && response && { statusCode: response.statusCode }),
              field,
            })
          }
        },
        async parallel<T, R>(items: readonly T[], run: (item: T, index: number) => R | Promise<R>, { concurrency = 3 } = {}) {
          ctx.require(Number.isSafeInteger(concurrency) && concurrency > 0, 'parallel.concurrency', 'operation')
          const results: R[] = []
          // 下一批必须等本批全部完成，避免网络返回顺序改变回放所需的派发顺序。
          for (let start = 0; start < items.length; start += concurrency) {
            const batch = items.slice(start, start + concurrency)
            await Promise.all(batch.map(async (item, offset) => {
              services.check?.()
              const index = start + offset
              results[index] = await run(item, index)
            }))
            services.check?.()
          }
          return results
        },
        maxPages: services.maxPages ?? 100,
        async getSearchType() {
          if (searchEnv !== 'searchone' || source.operations.getSearchFilter || !services.getSearchType)
            return 'all'
          try {
            const type = await service('getSearchType', services.getSearchType)
            return type === 'novel' || type === 'comic' || type === 'audio'
              ? type
              : 'all'
          }
          catch (error) {
            if (error instanceof SourceError && (error.code === 'transport' || error.code === 'unsupported'))
              return 'all'
            throw error
          }
        },
        screenWidth: () => services.screenWidth
          ? service('screenWidth', services.screenWidth)
          : Promise.resolve(undefined),
        browser: {
          sheet: options => service('browser.sheet', browser?.sheet?.bind(browser, options)),
          startHtml: options => service('browser.startHtml', browser?.startHtml?.bind(browser, options)),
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
          get(key) {
            if (profile && cache?.get)
              profile.cache.reads++
            return service('cache', cache?.get?.bind(cache, key))
          },
          set: (key, value) => writeCache(value, cache?.set?.bind(cache, key, value)),
          remove: key => writeCache(null, cache?.remove?.bind(cache, key)),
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
        refreshExplore: () => service('refreshExplore', services.refreshExplore),
        notify(message) { services.notify?.(message) },
      }
      const commit = cache?.commit?.bind(cache)
      if (services.wait || profile || commit) {
        cacheOperations.set(ctx.cache, {
          wait: services.wait,
          store: profile?.store,
          commit: commit && ((key, value, before) => writeCache(value, () => commit(key, value, before))),
        })
      }
      if (profile)
        profiles.set(ctx.require, profile)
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
      const input = args[0]
      const searchEnv = operation === 'search' && input && 'env' in input
        ? input.env
        : undefined
      return runner.invoke(operation, (ctx) => {
        // 仅在动态分派处收窄：operation、参数和返回值由同一个 K 约束。
        const method = source.operations[operation] as ((ctx: SourceContext, ...args: Parameters<SourceMethods[K]>) => ReturnType<SourceMethods[K]>) | undefined
        if (!method)
          throw new SourceError('operation', { sourceId: source.id, operation })
        return method(ctx, ...args)
      }, searchEnv)
    },
    async action(name: string, input: string) {
      const actions = source.actions
      if (!actions || !Object.hasOwn(actions, name))
        throw new SourceError('operation', { sourceId: source.id, operation: 'action' })
      await runner.invoke('action', ctx => actions[name](ctx, input))
    },
  }
}
