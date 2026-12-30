import type { RuntimeServices, SourceDefinition } from '../types/index.ts'
import { SourceError } from '../core/errors.ts'
import { createRuntime } from '../core/runtime.ts'
import { validateSourceOperations } from '../core/source-definition.ts'
import { AppCache, AppCookie, encodeGbkField, FlutterJSBridge, getHelp, Http } from './bridge.ts'
import { AppCall, createFeedback } from './feedback.ts'
import { heartbeatDelay, heartbeatKey, isLive } from './fullscreen.ts'
import { AppBrowser } from './native.ts'
import { APP_OPERATIONS, NATIVE_DEBUG_TYPES } from './protocol.ts'

/** 唯一的浏览器装配点；服务、函数全部安装后才通知原生就绪。 */
export function installApp(source: SourceDefinition, cookieJar = source.cookieJar ?? true, defaults: { author?: string, homepage?: string, userAgent?: string, renderPage?: RuntimeServices['renderPage'] } = {}) {
  validateSourceOperations(source)
  const bridge = new FlutterJSBridge(cookieJar)
  const http = new Http(defaults.userAgent)
  const browser = new AppBrowser()
  let fullscreenActive = false
  let detached: string | undefined
  const target = window as unknown as Record<string, unknown>
  // App 可能主动派发阅读事件，默认交还原生处理。
  target.callbackjs ??= async () => false
  target.gethelp = () => getHelp(defaults.author ?? source.author ?? '', defaults.homepage ?? '')

  const state = {
    memory: new Map<string, string>(),
    requestSequence: 0,
  }
  const cache = new AppCache()
  const cookie = new AppCookie()
  const feedback = createFeedback(message => void bridge.showToast(message))
  async function invoke<T>(
    name: string,
    operation: keyof SourceDefinition['operations'] | 'action',
    run: (runtime: ReturnType<typeof createRuntime>) => Promise<T>,
    fallback: T,
    env?: unknown,
  ) {
    const context = { sourceId: source.id, operation }
    const call = new AppCall(context)
    const notify = feedback(name, env)
    // 原生全屏会把后续开页请求推迟到退出后执行，半屏也必须在派发前检查。
    function busy(): never {
      notify('请先关闭上一层页面，稍后再试')
      throw new SourceError('operation', { ...context, field: 'browser.busy' })
    }
    async function foreground<T>(mode: 'sheet' | 'full', open: () => Promise<T>) {
      if (fullscreenActive)
        busy()
      if (detached) {
        const key = detached
        const clicked = Date.now()
        const stamp = await call.local(cache.get(key), 'cache').catch(() => undefined)
        call.check()
        // 以点击时刻判断。等待期间即使页面退出，也不能把旧点击变成新请求。
        if (key !== detached || fullscreenActive || stamp === undefined || isLive(stamp, clicked))
          busy()
        detached = undefined
        void cache.remove(key).catch(() => {})
      }
      if (mode === 'sheet')
        return open()
      fullscreenActive = true
      try {
        return await open()
      }
      finally {
        fullscreenActive = false
      }
    }
    if (operation === 'getLogin')
      browser.clearIdentities()
    const transport = {
      request: (method, url, options) => http.request(method, url, options, cookieJar ? undefined : call),
    } satisfies RuntimeServices['transport']
    const runtime = createRuntime(source, {
      renderPage: defaults.renderPage,
      check: () => call.check(),
      wait: pending => call.wait(pending),
      pendingRequests: call.pendingRequests,
      transport,
      getSearchType: () => bridge.getSearchType(),
      screenWidth: () => bridge.screenWidth(),
      sessionRequest: (method, url, session, options) => browser.sessionRequest(session.origin ?? source.url, method, url, session, options, transport, () => call.check()),
      browser: {
        sheet: options => foreground('sheet', () => call.interactive(() => browser.sheet(options))),
        open: ({ url, mimeType }) => browser.open(url, { mimeType }),
        start: options => foreground('full', () => call.interactive(() => browser.start(options))),
        startHtml: options => foreground('full', async () => {
          // 编码仍受回调截止时间约束，只有等待用户关闭页面时暂停计时。
          const page = await call.wait(browser.htmlPage(options))
          call.check()
          const { fullscreen } = options
          const key = fullscreen && heartbeatKey(fullscreen.id)
          try {
            return await call.interactive(() => browser.start(page))
          }
          catch (cause) {
            if (!key || Date.now() - fullscreen.openedAt < heartbeatDelay)
              throw cause
            const read = () => call.local(cache.get(key), 'cache').catch(() => null)
            if (!isLive(await read() ?? await read()))
              throw cause
            detached = key
            throw new SourceError('timeout', { ...context, field: 'browser.startHtml.detached' }, cause)
          }
          finally {
            if (key && key !== detached && Date.now() - fullscreen.openedAt >= heartbeatDelay)
              void cache.remove(key).catch(() => {})
          }
        }),
        load: options => browser.load(options),
      },
      debug: (type, data) => bridge.text(NATIVE_DEBUG_TYPES[type], data),
      cookie,
      cache: cache.forCall(call, operation === 'action'),
      encodeGbkField,
      refreshExplore: () => call.local(bridge.refreshExplore(), 'refreshExplore'),
      notify(message) {
        if (call.active)
          notify(message)
      },
    }, state)
    try {
      return await call.run(() => run(runtime))
    }
    catch (cause) {
      const error = cause instanceof SourceError
        ? cause
        : new SourceError('operation', { ...context, field: 'input' })
      void bridge.log({
        ...error.diagnostic(),
        operation: name,
      })
      notify(error)
      return fallback
    }
    finally {
      http.release(call)
    }
  }
  for (const [name, mapping] of Object.entries(APP_OPERATIONS)) {
    if (typeof source.operations[mapping.operation] !== 'function')
      continue
    target[name] = (...args: unknown[]) => invoke(
      name,
      mapping.operation,
      runtime => mapping.invoke(runtime, args, source),
      mapping.fallback,
      args[2],
    )
  }
  if (source.actions) {
    target.qysgAction = (payload: string) => invoke('action', 'action', async (runtime) => {
      const args = JSON.parse(decodeURIComponent(payload))
      if (!Array.isArray(args) || args.length !== 2 || !args.every(value => typeof value === 'string'))
        throw new TypeError('action')
      await runtime.action(args[0], args[1])
    }, undefined)
  }
  bridge.init()
}
