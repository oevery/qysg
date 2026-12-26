import type { RuntimeServices, SourceDefinition } from '../types/index.ts'
import { SourceError } from '../core/errors.ts'
import { createRuntime } from '../core/runtime.ts'
import { validateSourceOperations } from '../core/source-definition.ts'
import { AppCache, AppCookie, encodeGbkField, FlutterJSBridge, getHelp, Http } from './bridge.ts'
import { AppCall, createFeedback } from './feedback.ts'
import { AppBrowser } from './native.ts'
import { APP_OPERATIONS, NATIVE_DEBUG_TYPES } from './protocol.ts'

/** 唯一的浏览器装配点；服务、函数全部安装后才通知原生就绪。 */
export function installApp(source: SourceDefinition, cookieJar = source.cookieJar ?? true, defaults: { author?: string, homepage?: string, userAgent?: string, renderPage?: RuntimeServices['renderPage'] } = {}) {
  validateSourceOperations(source)
  const bridge = new FlutterJSBridge(cookieJar)
  const http = new Http(defaults.userAgent)
  const browser = new AppBrowser()
  let fullscreenActive = false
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
    // 不同动作有各自的 AppCall，但共用当前主源的前台浏览器。
    async function fullscreen(open: () => Promise<string>) {
      if (fullscreenActive) {
        notify('当前已有页面打开，请先返回并关闭上一层页面')
        throw new SourceError('operation', { ...context, field: 'browser.busy' })
      }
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
      screenWidth: () => bridge.screenWidth(),
      sessionRequest: (method, url, session, options) => browser.sessionRequest(session.origin ?? source.url, method, url, session, options, transport, () => call.check()),
      browser: {
        sheet: options => call.interactive(() => browser.sheet(options)),
        open: ({ url, mimeType }) => browser.open(url, { mimeType }),
        start: options => fullscreen(() => call.interactive(() => browser.start(options))),
        startHtml: options => fullscreen(async () => {
          // 编码仍受回调截止时间约束，只有等待用户关闭页面时暂停计时。
          const page = await call.wait(browser.htmlPage(options))
          call.check()
          return call.interactive(() => browser.start(page))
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
