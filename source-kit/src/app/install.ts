import type { SourceDefinition } from '../types/index.ts'
import { SourceError } from '../source-kit/errors.ts'
import { createRuntime } from '../source-kit/runtime.ts'
import { validateSourceOperations } from '../source-kit/source-definition.ts'
import { AppCache, AppCookie, FlutterJSBridge, getHelp, Http } from './bridge.ts'
import { AppBrowser } from './native.ts'
import { APP_OPERATIONS, NATIVE_DEBUG_TYPES } from './protocol.ts'

/** 唯一的浏览器装配点；服务、函数全部安装后才通知原生就绪。 */
export function installApp(source: SourceDefinition, cookieJar = source.cookieJar ?? true, defaults: { author?: string, homepage?: string, userAgent?: string } = {}) {
  validateSourceOperations(source)
  const bridge = new FlutterJSBridge(cookieJar)
  const http = new Http(defaults.userAgent)
  const browser = new AppBrowser()
  const target = window as unknown as Record<string, unknown>
  // App 可能主动派发阅读事件，默认交还原生处理。
  target.callbackjs ??= async () => false
  target.gethelp = () => getHelp(defaults.author ?? source.author ?? '', defaults.homepage ?? '')

  const runtime = createRuntime(source, {
    transport: http,
    screenWidth: () => bridge.screenWidth(),
    sessionRequest: (method, url, session, options) => browser.sessionRequest(source.url, method, url, session, options),
    browser: {
      sheet: options => browser.sheet(options),
      open: ({ url, mimeType }) => browser.open(url, { mimeType }),
      start: options => browser.start(options),
      load: options => browser.load(options),
    },
    debug: (type, data) => bridge.text(NATIVE_DEBUG_TYPES[type], data),
    cookie: new AppCookie(),
    cache: new AppCache(),
    notify: message => bridge.showToast(message),
  })
  for (const [name, mapping] of Object.entries(APP_OPERATIONS)) {
    if (typeof source.operations[mapping.operation] !== 'function')
      continue
    target[name] = async (...args: unknown[]) => {
      try {
        return await mapping.invoke(runtime, args, source)
      }
      catch (error) {
        if (error instanceof SourceError) {
          void bridge.log(JSON.stringify({
            ...error.diagnostic(),
            operation: name,
          }))
        }
        return mapping.fallback
      }
    }
  }
  if (source.actions) {
    target.qysgAction = async (payload: string) => {
      try {
        const args = JSON.parse(decodeURIComponent(payload))
        if (!Array.isArray(args) || args.length !== 2 || !args.every(value => typeof value === 'string'))
          throw new TypeError('action')
        await runtime.action(args[0], args[1])
      }
      catch (error) {
        void bridge.log(error instanceof SourceError
          ? error.diagnostic()
          : { operation: 'action', code: 'input' })
        await bridge.showToast('打开失败，请重试')
      }
    }
  }
  bridge.init()
}
