// 仅由 pnpm typecheck:runtime 编译检查，不作为运行脚本。
import type { FlutterJSBridge } from '../../src/app/bridge'
import type { Find, Q, SourceContext } from '../../src/index'
import { bookList, contentImage, defineSource } from '../../src/index'

declare const ctx: SourceContext
declare const document: Q
declare const bridge: FlutterJSBridge

ctx.fetchPage('https://example.com', { debugType: 'list' })
ctx.requestPage('https://example.com', { method: 'post', form: { q: 1 } })
ctx.http.head('https://example.com', { query: { q: 1 } })
const withBody = { headers: { 'Content-Type': 'text/plain' }, body: 'q=1' }
// @ts-expect-error GET 不接受原始请求体，即使选项来自变量。
ctx.http.get('https://example.com', withBody)
// @ts-expect-error HEAD 不接受表单。
ctx.http.head('https://example.com', { form: { q: 1 } })
// @ts-expect-error 页面默认 GET，提交表单需显式指定 POST。
ctx.fetchPage('https://example.com', { form: { q: 1 } })
// @ts-expect-error 显式 GET 同样不接受原始请求体。
ctx.requestPage('https://example.com', { method: 'get', body: 'q=1' })
// @ts-expect-error 原生数字不能进入共享运行上下文。
ctx.fetchPage('https://example.com', { debugType: 0 })
// @ts-expect-error 表单选项与已编码的原始请求体互斥。
ctx.http.post('https://example.com', { body: 'q=1', form: { q: 1 } })
bridge.text(0, '兼容原生入口')
// @ts-expect-error 具名调试须先经过 App 安装边界映射。
bridge.text('list', '不能直接传给原生')

bookList(ctx, document, () => ({ name: '', bookUrl: '' }), { container: 'main', items: 'a', containerField: 'search.list', invalid: 'skip' })
// @ts-expect-error 拒绝坏条目时必须显式声明条目诊断字段。
bookList(ctx, document, () => ({ name: '', bookUrl: '' }), { container: 'main', items: 'a', containerField: 'search.list', invalid: 'error' })

ctx.browser.start({ url: '/login', title: '登录', intercept: true })
// @ts-expect-error 浏览器作者入口使用具名选项。
ctx.browser.open('/login', 'text/html')
contentImage({ url: '/cover', headers: { Referer: 'https://example.com' } })
const webview: Find = { kind: 'webview', title: '登录', url: '/login', intercept: true }
// @ts-expect-error 列表项只能使用 URL。
const mixed: Find = { kind: 'list', title: '榜单', url: '/rank', js: 'open()' }
// @ts-expect-error 仅网页项支持拦截。
const intercept: Find = { kind: 'list', title: '榜单', url: '/rank', intercept: true }
void [webview, mixed, intercept]

defineSource({
  id: 'media',
  name: '媒体',
  url: 'https://example.com',
  operations: {
    shouldAllowNavigation: (_ctx, { url }) => url.startsWith('https:'),
    // @ts-expect-error 作者返回 Uint8Array，由适配层转为数值列表。
    decryptImage: () => [0, 255],
  },
})
