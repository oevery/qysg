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
  target.gethelp = () => getHelp(defaults.author ?? source.author ?? '', defaults.homepage ?? '')

  const runtime = createRuntime(source, {
    transport: http,
    sessionRequest: (method, url, session, options) => browser.sessionRequest(source.url, method, url, session, options),
    browser: {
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
        if (error instanceof SourceError)
          void bridge.log(JSON.stringify({ ...error.diagnostic(), operation: name }))
        return mapping.fallback
      }
    }
  }
  bridge.init()
}
