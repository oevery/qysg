import type { SourceContext } from '../types/runtime.ts'
import type { SourceMeta } from '../types/source.ts'
import { createRuntime } from '../core/runtime.ts'
import { AppCache, encodeGbkField, Http } from './bridge.ts'
import { AppBrowser, openBook, searchBooks } from './native.ts'

export interface PageContext extends Pick<SourceContext, 'http' | 'cache' | 'parsePage' | 'requestPage' | 'fetchPage' | 'parseJson' | 'require' | 'parallel'> {
  input: unknown
  notify: (message: string, options?: { persistent?: boolean }) => () => void
  app: { openBook: typeof openBook, searchBooks: typeof searchBooks }
}
type PageEntry = (ctx: PageContext & { root: HTMLElement }) => void | Promise<void>

/** 前台等待桥接注入，只有主书源会向 App 发送 CookieJar。 */
export async function startPage(entry: PageEntry, meta: SourceMeta, userAgent: string) {
  const root = document.getElementById('qysg-page')!
  if (!window.flutter_inappwebview) {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(ready, 1500)
      function ready() {
        clearTimeout(timer)
        window.removeEventListener('flutterInAppWebViewPlatformReady', ready)
        resolve()
      }
      window.addEventListener('flutterInAppWebViewPlatformReady', ready)
    })
  }
  let dismiss: (() => void) | undefined
  function notify(message: string, { persistent = false } = {}) {
    dismiss?.()
    const toast = document.createElement('div')
    toast.className = 'qysg-toast'
    toast.setAttribute('role', 'status')
    toast.textContent = message
    document.body.append(toast)
    const timer = persistent
      ? undefined
      : setTimeout(close, 2600)
    function close() {
      clearTimeout(timer)
      toast.remove()
    }
    dismiss = close
    return close
  }
  const source = {
    ...meta,
    operations: {},
    actions: {
      mount: (ctx: SourceContext) => entry({
        root,
        notify,
        input: JSON.parse(root.dataset.input ?? 'null'),
        http: ctx.http,
        cache: ctx.cache,
        parsePage: ctx.parsePage,
        fetchPage: ctx.fetchPage,
        requestPage: ctx.requestPage,
        parseJson: ctx.parseJson,
        require: ctx.require,
        parallel: ctx.parallel,
        app: { openBook, searchBooks },
      }),
    },
  }
  const browser = new AppBrowser()
  const transport = new Http(userAgent)
  const runtime = createRuntime(source, {
    sessionRequest: (method, url, session, options) => browser.sessionRequest(session.origin ?? source.url, method, url, session, options, transport),
    transport,
    cache: new AppCache(),
    encodeGbkField,
    document: document.implementation.createHTMLDocument(''),
  })
  try {
    await runtime.action('mount', '')
    root.dispatchEvent(new window.Event('qysg:mount', { bubbles: true }))
  }
  catch {
    root.textContent = '页面加载失败，请关闭后重试'
  }
}
