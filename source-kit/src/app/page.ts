import type { SourceContext } from '../types/runtime.ts'
import type { SourceMeta } from '../types/source.ts'
import type { PageEntry } from '../ui/entry.ts'
import { createRuntime } from '../core/runtime.ts'
import { AppCache, encodeGbkField, Http } from './bridge.ts'
import { AppBrowser, openBook, searchBooks } from './native.ts'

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
  const source = {
    ...meta,
    operations: {},
    actions: {
      mount: (ctx: SourceContext) => entry({
        root,
        input: root.dataset.input ?? '',
        http: ctx.http,
        cache: ctx.cache,
        parsePage: ctx.parsePage,
        fetchPage: ctx.fetchPage,
        requestPage: ctx.requestPage,
        parseJson: ctx.parseJson,
        require: ctx.require,
        openBook,
        searchBooks,
      }),
    },
  }
  const browser = new AppBrowser()
  const runtime = createRuntime(source, {
    sessionRequest: (method, url, session, options) => browser.sessionRequest(session.origin ?? source.url, method, url, session, options),
    transport: new Http(userAgent),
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
