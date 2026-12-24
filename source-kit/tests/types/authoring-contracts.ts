// 仅由 pnpm typecheck:runtime 编译检查，不作为运行脚本。
import type { FlutterJSBridge } from '../../src/app/bridge'
import type { Find, HttpClientOptions, HttpRequestOptions, Q, SourceContext } from '../../src/index'
import { bookList, contentImage, defineSource, defineStore, find } from '../../src/index'
import { openSettings } from '../../src/index.ts'

declare const ctx: SourceContext
declare const document: Q
declare const bridge: FlutterJSBridge

const useCounter = defineStore('typed', {
  state: () => ({
    count: 0,
    label: '',
    details: { count: 1 },
  }),
  persist: {
    pick: ['count'],
  },
})
defineStore('bad', {
  state: () => ({ count: 0 }),
  persist: {
    // @ts-expect-error 持久化字段必须来自状态。
    pick: ['other'],
  },
})
useCounter(ctx).then((store) => {
  // @ts-expect-error 字段只读，更新通过 $patch 提交。
  store.count++
  // @ts-expect-error 值类型必须匹配。
  void store.$patch({ count: '1' })
  // @ts-expect-error 嵌套字段也必须通过替换更新。
  store.details.count++
  // @ts-expect-error 使用同步函数计算更新内容。
  void store.$patch(async () => ({ count: 1 }))
  return store.$patch(state => ({ count: state.count + 1 }))
})

ctx.fetchPage('https://example.com', { method: 'GET', debugType: 'list' })
ctx.fetchPage('https://example.com', { method: 'get' })
ctx.requestPage('https://example.com', { method: 'post', body: '' })
const post = {
  method: 'POST' as const,
  form: { q: 1 },
}
ctx.http('https://example.com', post)
ctx.requestPage('https://example.com', { ...post, debugType: 'list' })
// @ts-expect-error HEAD 没有可解析的页面。
ctx.fetchPage('https://example.com', { method: 'HEAD' })
const session = { page: '/', tokenKey: 'test' }
ctx.http('https://example.com', {
  method: 'POST',
  json: { page: 1 },
  dynamicBody: true,
})
ctx.http('https://example.com', { session, method: 'POST', body: '' })
const api = ctx.http.create({ baseUrl: 'https://example.com' })
const options = { session, method: 'POST' as const, json: {} }
// @ts-expect-error 页面请求不能隐式忽略会话。
ctx.requestPage('https://example.com', options)
const pending = api('/read', options)
// @ts-expect-error 单次会话没有完整响应头。
pending.then(response => response.headers)
const config = { baseUrl: 'https://example.com', session }
// @ts-expect-error 普通客户端配置不能擦除已绑定的会话。
const ordinaryClient: HttpClientOptions = config
// @ts-expect-error 普通请求选项不能擦除单次会话。
const ordinaryRequest: HttpRequestOptions = options
void [ordinaryClient, ordinaryRequest]
const reader = ctx.http.create(config)
// @ts-expect-error 已绑定的会话不能通过变量覆盖。
reader('/read', options)
// @ts-expect-error WebView 不支持 HEAD。
ctx.http('https://example.com', { session, method: 'HEAD' })
// @ts-expect-error 提交 JSON 需要 POST。
ctx.http('https://example.com', { json: {} })
// @ts-expect-error 普通请求的取消由运行器控制。
ctx.http('https://example.com', { signal: new AbortController().signal })
// @ts-expect-error GET 无请求体类型。
ctx.http('https://example.com', { contentType: 'text/plain' })
// @ts-expect-error 只有 POST 可声明动态请求体。
ctx.http.get('https://example.com', { dynamicBody: true })
// @ts-expect-error JSON 和表单互斥。
ctx.http.post('https://example.com', { json: {}, form: {} })
ctx.http.head('https://example.com', {
  query: { q: 1 },
})
const withBody = {
  headers: { 'Content-Type': 'text/plain' },
  body: 'q=1',
}
// @ts-expect-error GET 不接受原始请求体，即使选项来自变量。
ctx.http.get('https://example.com', withBody)
ctx.http.head('https://example.com', {
  // @ts-expect-error HEAD 不接受表单。
  form: { q: 1 },
})
// @ts-expect-error 页面默认 GET，提交表单需显式指定 POST。
ctx.fetchPage('https://example.com', {
  form: { q: 1 },
})
// @ts-expect-error 显式 GET 同样不接受原始请求体。
ctx.requestPage('https://example.com', { method: 'get', body: 'q=1' })
// @ts-expect-error 原生数字不能进入共享运行上下文。
ctx.fetchPage('https://example.com', { debugType: 0 })
ctx.http.post('https://example.com', {
  body: 'q=1',
  // @ts-expect-error 表单选项与已编码的原始请求体互斥。
  form: { q: 1 },
})
bridge.text(0, '兼容原生入口')
// @ts-expect-error 具名调试须先经过 App 安装边界映射。
bridge.text('list', '不能直接传给原生')

bookList(ctx, document, () => ({ name: '', bookUrl: '' }), {
  container: 'main',
  items: 'a',
  containerField: 'search.list',
  invalid: 'skip',
})
// @ts-expect-error 拒绝坏条目时必须显式声明条目诊断字段。
bookList(ctx, document, () => ({ name: '', bookUrl: '' }), {
  container: 'main',
  items: 'a',
  containerField: 'search.list',
  invalid: 'error',
})

ctx.browser.start({ url: '/login', title: '登录', intercept: true })
// @ts-expect-error 浏览器作者入口使用具名选项。
ctx.browser.open('/login', 'text/html')
contentImage({
  url: '/cover',
  headers: { Referer: 'https://example.com' },
})
const webview: Find = {
  kind: 'webview',
  title: '登录',
  url: '/login',
  intercept: true,
}
// @ts-expect-error 列表项只能使用 URL。
const mixed: Find = {
  kind: 'list',
  title: '榜单',
  url: '/rank',
  js: 'open()',
}
// @ts-expect-error 仅网页项支持拦截。
const intercept: Find = {
  kind: 'list',
  title: '榜单',
  url: '/rank',
  intercept: true,
}
void [webview, mixed, intercept]

const settings = find.settings({
  route: find.select({
    title: '线路',
    options: ['官方', '自定义'],
    default: '官方',
  }),
  address: find.input({ title: '地址' }),
})
void settings.read(ctx).then((values) => {
  const route: '官方' | '自定义' = values.route
  const address: string = values.address
  void [route, address]
})
void openSettings(ctx, settings, {
  page: 'settings',
  title: '设置',
  controls: {
    // @ts-expect-error 输入字段不能用开关。
    address: { type: 'switch' },
    route: {
      // @ts-expect-error 依赖项必须是已声明的选项。
      when: { key: 'route', value: '已下线' },
    },
  },
})
find.select({
  title: '线路',
  options: ['官方'],
  // @ts-expect-error 默认值必须是选项之一。
  default: '其他',
})
// @ts-expect-error 设置控件只能使用非整行宽度。
find.input({ title: '地址', width: 'full' })
// @ts-expect-error 原生按钮同样禁止整行。
const fullButton: Find = {
  kind: 'button',
  title: '恢复',
  action: 'reset()',
  width: 3,
}
// @ts-expect-error 控件只接受 action，不能同时传入 URL。
const linkedSelect: Find = {
  kind: 'select',
  title: '线路',
  options: ['官方'],
  default: '官方',
  url: '/',
}
void [fullButton, linkedSelect]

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

defineSource({
  id: 'demo',
  name: '书库',
  url: 'https://example.invalid',
  pages: { library: './library.tsx' },
  operations: {
    async getDiscoveryEntries(ctx) {
      // @ts-expect-error 操作与动作共用页面名称。
      await ctx.page.open('missing', { title: '未声明' })
      return []
    },
  },
  actions: {
    async show(ctx) {
      await ctx.page.open('library', { title: '书库' })
      // @ts-expect-error 页面名称由 pages 推导。
      await ctx.page.open('missing', { title: '未声明' })
    },
  },
})

defineSource({
  id: 'plain',
  name: '普通源',
  url: 'https://example.invalid',
  operations: {},
  actions: {
    async show(ctx) {
      // @ts-expect-error 无页面声明时不能打开页面。
      await ctx.page.open('settings', { title: '设置' })
    },
  },
})
