import type { SourceDefinition, SourceMethods } from '../types/index.ts'
import { SourceError } from '../source-kit/errors.ts'
import { createRuntime } from '../source-kit/runtime.ts'
import { AppCache, AppCookie, FlutterJSBridge, getHelp, Http } from './bridge.ts'
import { AppBrowser } from './native.ts'
import { NATIVE_DEBUG_TYPES, SOURCE_FUNCTIONS } from './protocol.ts'

const fallbacks = {
  search: '[]',
  info: '{}',
  chapter: '[]',
  content: '',
  getfinds: '[]',
  find: '[]',
  gethelp: '',
  getloginurl: '',
  login: false,
} satisfies Record<keyof SourceMethods, string | boolean>

/** 唯一的浏览器装配点；服务、函数全部安装后才通知原生就绪。 */
export function installApp(source: SourceDefinition, cookieJar = source.cookieJar ?? true, defaults: { author?: string, homepage?: string, userAgent?: string } = {}) {
  const bridge = new FlutterJSBridge(cookieJar)
  const http = new Http(defaults.userAgent)
  const browser = new AppBrowser()
  const target = window as unknown as Record<string, unknown>
  target.gethelp = () => getHelp(defaults.author ?? source.author ?? '', defaults.homepage ?? '')

  const runtime = createRuntime(source, {
    transport: http,
    sessionGet: (url, session) => browser.sessionGet(source.url, url, session),
    debug: (type, data) => bridge.text(NATIVE_DEBUG_TYPES[type], data),
    cookie: new AppCookie({ failure: 'throw' }),
    cache: new AppCache({ failure: 'throw' }),
    notify: message => bridge.showToast(message),
  })
  for (const name of SOURCE_FUNCTIONS) {
    if (typeof source.operations[name as keyof SourceMethods] !== 'function')
      continue
    const operation = name as keyof SourceMethods
    target[name] = async (...args: Parameters<SourceMethods[typeof operation]>) => {
      try {
        const result = await runtime.execute(operation, ...args)
        return ['content', 'gethelp', 'getloginurl', 'login'].includes(operation) ? result : JSON.stringify(result)
      }
      catch (error) {
        if (error instanceof SourceError)
          void bridge.log(JSON.stringify(error.diagnostic()))
        return fallbacks[operation]
      }
    }
  }
  bridge.init()
}
