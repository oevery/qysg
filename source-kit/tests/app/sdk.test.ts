// @vitest-environment node
import type { SourceHttp } from '../../src/index'
import { Window } from 'happy-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { AppCache, encodeGbkField } from '../../src/app/bridge'
import { pageRenderer } from '../../src/app/document'
import { installApp } from '../../src/app/install'
import { AppBrowser, BridgeError } from '../../src/app/native'
import { startPage } from '../../src/app/page'
import { createRuntime } from '../../src/core/runtime'
import { defineSource } from '../../src/core/source-definition'
import { createBook, EncodingError, SourceError } from '../../src/index'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const searchSource = defineSource({
  id: 'searchtype',
  name: '分类',
  url: 'https://example.org',
  operations: {
    async search(ctx, { page }) {
      if (page !== 1)
        return []
      return [
        createBook({ name: await ctx.getSearchType(), bookUrl: 'https://example.org/book' }),
      ]
    },
  },
})

it('单源搜索按需读取原生分类，换源和自定义筛选跳过桥接', async () => {
  const callHandler = vi.fn()
  const app = {
    flutter_inappwebview: { callHandler },
    search: vi.fn(),
  }
  vi.stubGlobal('window', app)
  async function selected(env?: string) {
    const books = JSON.parse(await app.search('书', 1, env))
    return books[0].name
  }
  installApp(searchSource)
  for (const [value, expected] of [
    [0, 'novel'],
    [1, 'audio'],
    [2, 'comic'],
    ['2', 'comic'],
    [-1, 'all'],
    [null, 'all'],
    [4, 'all'],
  ]) {
    callHandler.mockClear().mockResolvedValueOnce(value)
    expect(await selected('searchone')).toBe(expected)
    expect(callHandler).toHaveBeenCalledExactlyOnceWith('getsearch')
  }
  callHandler.mockRejectedValueOnce(new Error('unsupported'))
  expect(await selected('searchone')).toBe('all')

  callHandler.mockClear()
  expect(await selected('change')).toBe('all')
  expect(await selected()).toBe('all')
  await app.search('书', 2, 'searchone')
  expect(callHandler).not.toHaveBeenCalled()

  installApp({
    ...searchSource,
    operations: {
      ...searchSource.operations,
      getSearchFilter: () => 'https://example.org/filter',
    },
  })
  callHandler.mockClear()
  expect(await selected('searchone')).toBe('all')
  expect(callHandler).not.toHaveBeenCalled()
})

it('注入的搜索分类服务失败或返回未知值时回退全部，运行时终止仍生效', async () => {
  const getSearchType = vi.fn()
  const runtime = createRuntime(searchSource, {
    getSearchType,
    transport: {
      request: vi.fn(),
    },
  })
  const search = () => runtime.execute('search', { keyword: '猫', page: 1, env: 'searchone' })
  getSearchType.mockRejectedValueOnce(new Error('unavailable'))
  await expect(search()).resolves.toMatchObject([
    { name: 'all' },
  ])
  getSearchType.mockResolvedValueOnce('unknown')
  await expect(search()).resolves.toMatchObject([
    { name: 'all' },
  ])
  for (const code of ['timeout', 'cancelled', 'budget'] as const) {
    getSearchType.mockRejectedValueOnce(new SourceError(code, { sourceId: searchSource.id, operation: 'search' }))
    await expect(search()).rejects.toMatchObject({ code })
  }
})

it('全屏超时后按需判断占用，退出前的点击不补开，过期后新点击恢复', async () => {
  vi.useFakeTimers()
  const host = new Window()
  const url = 'https://example.org/'
  const cache = new Map<string, string>()
  const native = Promise.withResolvers<string>()
  const callHandler = vi.fn(async (name: string, key: string, value: string) => {
    if (name === 'base64encode') {
      host.document.body.innerHTML = key.split('<body>')[1].split('<script')[0]
      return 'YWJj'
    }
    if (name === 'startBrowser')
      return native.promise
    if (name === 'cache.get')
      return cache.get(key) ?? ''
    if (name === 'cache.set')
      cache.set(key, value)
    if (name === 'cache.remove')
      cache.delete(key)
  })
  const target = Object.assign(host, {
    flutter_inappwebview: { callHandler },
  })
  vi.stubGlobal('window', target)
  vi.stubGlobal('document', host.document)
  const meta = { id: 'probe', name: '前台', url }
  installApp(defineSource({
    ...meta,
    pages: { list: './list.tsx' },
    operations: {},
    actions: {
      async list(ctx) { await ctx.page.open('list', { title: '列表' }) },
      async sheet(ctx) { await ctx.browser.sheet({ url, title: '评论' }) },
    },
  }), true, {
    renderPage: pageRenderer('', ''),
  })
  const { qysgAction } = target as unknown as { qysgAction: (payload: string) => Promise<void> }
  const invoke = (name: string) => qysgAction(JSON.stringify([name, '']))
  const open = invoke('list')
  // WebView 比原生调用晚 5.3 秒挂载，首次心跳仍须赶上原生超时。
  await vi.advanceTimersByTimeAsync(5300)
  await startPage(() => {}, meta, 'test')
  await vi.advanceTimersByTimeAsync(48700)
  expect(cache.size).toBe(0)
  await vi.advanceTimersByTimeAsync(6000)
  // 原生返回失败时第一次读缓存也失败，仍应给页面一次刷新机会。
  callHandler.mockRejectedValueOnce(new Error('cache unavailable'))
  native.reject(new Error('native'))
  await vi.advanceTimersByTimeAsync(2100)
  expect(callHandler).toHaveBeenCalledWith('log', expect.stringContaining('browser.startHtml.detached'))
  expect(callHandler).not.toHaveBeenCalledWith('showToast', expect.anything())
  callHandler.mockClear()
  await vi.advanceTimersByTimeAsync(120000)
  const idleReads = callHandler.mock.calls.filter(([name]) => name === 'cache.get').length
  const idleWrites = callHandler.mock.calls.filter(([name]) => name === 'cache.set').length
  const blocked = Promise.all([
    invoke('sheet'),
    invoke('list'),
  ])
  await vi.advanceTimersByTimeAsync(850)
  // 原生销毁 WebView 可能不触发 pagehide，停止前台写入，保留最后一个时间戳。
  const handler = callHandler.getMockImplementation()!
  callHandler.mockImplementation(async (name, key, value) => {
    if (name === 'cache.set')
      throw new Error('page closed')
    return handler(name, key, value)
  })
  await vi.advanceTimersByTimeAsync(4000)
  await Promise.all([open, blocked])
  expect(callHandler.mock.calls.filter(([name]) => name.startsWith('startBrowser'))).toEqual([])
  expect(callHandler.mock.calls.filter(([name]) => name === 'showToast')).toHaveLength(2)
  expect(idleReads).toBe(0)
  expect(idleWrites).toBeLessThanOrEqual(120)
  await invoke('sheet')
  expect(callHandler.mock.calls.filter(([name]) => name === 'startBrowserDp')).toHaveLength(1)
  expect(cache.size).toBe(0)
  host.dispatchEvent(new host.Event('pagehide'))
  await host.happyDOM.close()
})

it('半屏普通请求走同源 fetch，显式原生会话仍通过原生 HTTP 发送', async () => {
  const url = 'https://example.org/'
  const host = new Window({ url })
  host.document.body.innerHTML = '<main id="qysg-page" data-sheet></main>'
  const callHandler = vi.fn()
  const fetch = vi.fn(async (_url: string, _options: RequestInit) => new Response('中文', {
    status: 429,
    headers: { 'Retry-After': '10' },
  }))
  Object.assign(host, {
    flutter_inappwebview: { callHandler },
    fetch,
  })
  vi.stubGlobal('window', host)
  vi.stubGlobal('document', host.document)
  let http!: SourceHttp
  await startPage((ctx) => {
    http = ctx.http
  }, { id: 'sheet', name: '评论', url }, 'test')
  const result = await http(url, {
    method: 'POST',
    json: { page: 1 },
    throwOnHttpError: false,
  })
  expect(result).toMatchObject({
    text: '中文',
    bodyBase64: '5Lit5paH',
    statusCode: 429,
    headers: {
      'retry-after': ['10'],
    },
  })
  await expect(http(url)).rejects.toMatchObject({
    code: 'http',
    context: { statusCode: 429 },
  })
  expect(fetch).toHaveBeenCalledTimes(2)
  const options = fetch.mock.calls[0][1]
  expect(options).toMatchObject({
    mode: 'same-origin',
    credentials: 'same-origin',
    method: 'POST',
    body: '{"page":1}',
  })
  expect(new Headers(options.headers).get('content-type')).toContain('application/json')
  expect(callHandler).not.toHaveBeenCalled()
  callHandler.mockResolvedValueOnce(JSON.stringify({ token: 'fixture', expiresAt: Date.now() + 60000 }))
    .mockResolvedValueOnce({ statusCode: 200, data: '原生结果' })
  const session = await http(url, {
    session: { transport: 'native', page: '/', tokenKey: 'test' },
  })
  expect(session.text).toBe('原生结果')
  expect(callHandler.mock.calls.map(([name]) => name)).toEqual(['webview', 'http'])
  expect(fetch).toHaveBeenCalledTimes(2)
  const png = Uint8Array.of(0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10)
  fetch.mockResolvedValueOnce(new Response(png, {
    headers: { 'Content-Type': 'image/png' },
  }))
  await expect(http(`${url}cover.png`)).resolves.toMatchObject({ bodyBase64: 'iVBORw0KGgo=' })
  fetch.mockResolvedValueOnce(new Response(png, {
    headers: { 'Content-Type': 'text/plain' },
  }))
  await expect(http(`${url}invalid.txt`)).rejects.toMatchObject({ code: 'encoding' })
  await host.happyDOM.close()
})

it('复用混合参数时按调用方法区分网页和内嵌 HTML', async () => {
  const options = {
    url: 'https://example.org/book',
    title: '详情',
    headers: { Referer: 'https://example.org/' },
    intercept: true,
    html: '中文',
  }
  const callHandler = vi.fn(async (name: string) => name === 'base64encode'
    ? '5Lit5paH'
    : '已关闭')
  const target: Record<string, any> = {
    flutter_inappwebview: { callHandler },
  }
  vi.stubGlobal('window', target)
  installApp(defineSource({
    id: 'mixed',
    name: '混合参数',
    url: options.url,
    operations: {
      shouldAllowNavigation: () => true,
    },
    actions: {
      async open(ctx) {
        await ctx.browser.start(options)
        await ctx.browser.startHtml(options)
      },
    },
  }))
  callHandler.mockClear()
  await target.qysgAction(JSON.stringify(['open', '']))
  expect(callHandler.mock.calls).toEqual([
    [
      'startBrowserWithShouldOverrideUrlLoading',
      options.url,
      '详情',
      JSON.stringify(options.headers),
    ],
    ['base64encode', '中文'],
    [
      'startBrowser',
      'data:text/html;base64,5Lit5paH',
      '详情',
      '{}',
    ],
  ])
})

it('全屏返回前拒绝本实例的全屏与半屏，独立实例可用，返回后仅响应新点击', async () => {
  const url = 'https://example.org'
  const opened = Promise.withResolvers<void>()
  const closed = Promise.withResolvers<string>()
  const callHandler = vi.fn(async (name: string) => {
    if (name === 'startBrowser') {
      opened.resolve()
      return closed.promise
    }
    if (name === 'base64encode')
      return '5Lit5paH'
    return null
  })
  const source = defineSource({
    id: 'foreground',
    name: '前台交互',
    url,
    operations: {
      shouldAllowNavigation: () => true,
    },
    actions: {
      async html(ctx) {
        await ctx.browser.startHtml({ title: '内嵌', html: '中文' })
      },
      async link(ctx) {
        await ctx.browser.start({ url, title: '网页', intercept: true })
      },
      async sheet(ctx) {
        await ctx.browser.sheet({ url, title: '评论' })
      },
      async inline(ctx) {
        await ctx.browser.sheet({ url, title: '评论', html: '<p>评论</p>' })
      },
    },
  })
  const target: Record<string, any> = {
    flutter_inappwebview: { callHandler },
  }
  vi.stubGlobal('window', target)
  installApp(source)
  const first = target.qysgAction
  const invoke = (name: string) => first(JSON.stringify([name, '']))
  const pending = invoke('html')
  await opened.promise
  await invoke('link')
  expect(callHandler).not.toHaveBeenCalledWith('startBrowserWithShouldOverrideUrlLoading', url, '网页', '{}')
  expect(callHandler).toHaveBeenCalledWith('showToast', '请先关闭上一层页面，稍后再试')
  await invoke('sheet')
  await invoke('inline')
  expect(callHandler.mock.calls.filter(([name]) => name === 'showToast')).toHaveLength(3)
  expect(callHandler.mock.calls.some(([name]) => name.startsWith('startBrowserDp'))).toBe(false)
  installApp(source)
  await target.qysgAction(JSON.stringify(['link', '']))
  expect(callHandler).toHaveBeenCalledWith('startBrowserWithShouldOverrideUrlLoading', url, '网页', '{}')
  closed.reject(new Error('native rejected'))
  await pending
  expect(callHandler.mock.calls.some(([name]) => name.startsWith('startBrowserDp'))).toBe(false)
  await invoke('sheet')
  await invoke('inline')
  expect(callHandler).toHaveBeenCalledWith('startBrowserDp', url, '评论')
  expect(callHandler).toHaveBeenCalledWith('startBrowserDpwithHtml', url, '<p>评论</p>', '评论')
  callHandler.mockClear()
  await invoke('link')
  expect(callHandler).toHaveBeenCalledWith('startBrowserWithShouldOverrideUrlLoading', url, '网页', '{}')
})

it('前台内置页使用原生编码并传回编辑后的 HTML，编码失败时停止启动', async () => {
  const callHandler = vi.fn().mockResolvedValue(null)
  const target: Record<string, any> = {
    flutter_inappwebview: { callHandler },
  }
  vi.stubGlobal('window', target)
  installApp(defineSource({
    id: 'html',
    name: '内置页面',
    url: 'https://example.com',
    operations: {
      getHelp: ctx => ctx.browser.startHtml({ title: '设置', html: '中文' }),
    },
  }))
  callHandler.mockResolvedValueOnce('5Lit\n5paH').mockResolvedValueOnce('<p>保存</p>')
  expect(await target.gethelp()).toBe('<p>保存</p>')
  expect(callHandler).toHaveBeenCalledWith('base64encode', '中文')
  expect(callHandler).toHaveBeenCalledWith('startBrowser', 'data:text/html;base64,5Lit5paH', '设置', '{}')
  for (const invalid of ['', '%%%', 'abc', 'a===']) {
    callHandler.mockClear().mockResolvedValue(invalid)
    expect(await target.gethelp()).toBe('')
    expect(callHandler).not.toHaveBeenCalledWith('startBrowser', expect.anything(), expect.anything(), expect.anything())
    expect(callHandler).toHaveBeenCalledWith('log', expect.stringContaining('browser.startHtml'))
  }
})

it.each(['standard', 'app'])('%s 表单编码失败不会沿用上次成功请求的编号', async (environment) => {
  if (environment === 'app')
    vi.stubGlobal('TextDecoder', undefined)
  const url = 'https://example.com/'
  const source = defineSource({
    id: 'form',
    name: '表单',
    url,
    operations: {
      async getHelp(ctx) {
        await ctx.http.get(url)
        await ctx.http.post(url, {
          form: { s: '🙂' },
          formEncoding: 'gbk',
        })
        return ''
      },
    },
  })
  const request = vi.fn().mockResolvedValue({
    statusCode: 200,
    statusMessage: 'OK',
    method: 'get',
    headers: {},
    data: 'ok',
    body: '',
  })
  const runtime = createRuntime(source, {
    transport: { request },
    encodeGbkField,
  })
  const result = runtime.execute('getHelp')
  await expect(result).rejects.toMatchObject({ code: 'encoding' })
  await expect(result).rejects.toHaveProperty('context', {
    sourceId: 'form',
    operation: 'getHelp',
    field: 'input.encoding',
  })
  expect(request).toHaveBeenCalledTimes(1)
})

it('原生 GBK 规范化尾字节，拒绝丢字、替换字符和错误的百分号序列', async () => {
  const callHandler = vi.fn().mockResolvedValueOnce('%ce%d2%81A')
  vi.stubGlobal('window', {
    flutter_inappwebview: { callHandler },
  })
  await expect(encodeGbkField('我丄 +€')).resolves.toBe('%CE%D2%81A%20%2B%80')
  expect(callHandler).toHaveBeenCalledWith('utf8ToGbkUrlEncoded', '我丄')
  for (const response of [
    '',
    '%3F',
    '%81%7F',
    '%81%GG',
    '%81%40%81%40',
    null,
  ]) {
    callHandler.mockResolvedValueOnce(response)
    await expect(encodeGbkField('中')).rejects.toThrow(EncodingError)
  }
})

it('捕获页面资源时将匹配规则传给原生的资源参数', async () => {
  const callHandler = vi.fn().mockResolvedValue('result')
  vi.stubGlobal('window', {
    flutter_inappwebview: { callHandler },
  })
  const browser = new AppBrowser()
  expect(await browser.load({
    url: 'https://example.com',
    capture: { kind: 'source', pattern: '/chapter/' },
  })).toBe('result')
  expect(callHandler).toHaveBeenLastCalledWith('webview', 'https://example.com', '', '', '', '{}', '', '/chapter/')
})

it('原生调用区分不可用和拒绝，并保留可安全输出的诊断', async () => {
  await expect(new AppBrowser().open('url')).rejects.toMatchObject({ code: 'unavailable', handler: 'openurl' })
  const cause = new Error('private credential')
  vi.stubGlobal('window', {
    flutter_inappwebview: {
      callHandler: vi.fn().mockRejectedValue(cause),
    },
  })
  const error = await new AppCache().get('secret').catch(error => error)
  expect(error).toBeInstanceOf(BridgeError)
  expect(error.cause).toBe(cause)
  expect(error.diagnostic()).toEqual({ code: 'call', handler: 'cache.get' })
})

it('真实装配不会把缓存写失败当作登录成功，原生正常空返回仍允许成功', async () => {
  let fail = true
  const calls: string[] = []
  const target: Record<string, any> = {
    flutter_inappwebview: {
      callHandler: async (name: string, arg: string) => {
        if (name === 'cache.set' && fail)
          throw new Error('private native failure')
        if (name === 'log')
          calls.push(arg)
        return null
      },
    },
  }
  vi.stubGlobal('window', target)
  installApp(defineSource({
    id: 'sdk',
    name: 'SDK',
    url: 'https://example.com',
    operations: {
      async login(ctx) {
        await ctx.cache.set('login', 'true')
        return true
      },
    },
  }))
  expect(await target.login()).toBe(false)
  expect(calls).toHaveLength(1)
  expect(JSON.parse(calls[0])).toMatchObject({ code: 'transport', field: 'cache' })
  expect(calls[0]).not.toContain('private')
  fail = false
  expect(await target.login()).toBe(true)
})

it('运行时缓存区分未命中、不可用和失败，实例内存独立', async () => {
  const source = defineSource({
    id: 'cache',
    name: 'Cache',
    url: 'https://example.com',
    operations: {
      async getHelp(ctx) {
        const previous = ctx.cache.memory.get('last') ?? 'cold'
        ctx.cache.memory.set('last', 'warm')
        return `${previous}/${await ctx.cache.get('key')}`
      },
    },
  })
  const transport = {
    request: vi.fn(),
  }
  const cache = {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn(),
  }
  const runtime = createRuntime(source, { transport, cache })
  expect(await runtime.execute('getHelp')).toBe('cold/null')
  cache.get.mockResolvedValue('stored')
  expect(await runtime.execute('getHelp')).toBe('warm/stored')
  expect(await createRuntime(source, { transport, cache }).execute('getHelp')).toBe('cold/stored')
  await expect(createRuntime(source, { transport }).execute('getHelp')).rejects.toMatchObject({
    code: 'unsupported',
    context: { field: 'cache' },
  })
  cache.get.mockRejectedValue(new Error('read failure'))
  await expect(runtime.execute('getHelp')).rejects.toMatchObject({
    code: 'transport',
    context: { field: 'cache' },
  })
})

it('离线运行时仅调用注入的服务', async () => {
  const url = 'https://example.com/'
  const source = defineSource({
    id: 'services',
    name: 'Services',
    url,
    operations: {
      async getHelp(ctx) {
        return await ctx.browser.load({ url })
      },
      async getSearchFilter(ctx) {
        await ctx.cookie.remove(url)
        return ''
      },
      async getDiscoveryFilter(ctx) {
        await ctx.cache.remove('entry')
        return ''
      },
      async login(ctx) {
        return (await ctx.cache.getLoginInfo()) !== null
      },
    },
  })
  const transport = {
    request: vi.fn(),
  }
  const runtime = createRuntime(source, { transport })
  await expect(runtime.execute('getHelp')).rejects.toMatchObject({
    code: 'unsupported',
    context: { field: 'browser.load' },
  })
  await expect(runtime.execute('getSearchFilter')).rejects.toMatchObject({
    code: 'unsupported',
    context: { field: 'cookie.remove' },
  })
  await expect(runtime.execute('getDiscoveryFilter', { url })).rejects.toMatchObject({
    code: 'unsupported',
    context: { field: 'cache.remove' },
  })
  await expect(runtime.execute('login')).rejects.toMatchObject({
    code: 'unsupported',
    context: { field: 'cache.getLoginInfo' },
  })
  const load = vi.fn().mockResolvedValue('<html></html>')
  const getLoginInfo = vi.fn().mockResolvedValue(null)
  const injected = createRuntime(source, {
    transport,
    browser: { load },
    cache: { getLoginInfo },
  })
  await expect(injected.execute('getHelp')).resolves.toBe('<html></html>')
  expect(load).toHaveBeenCalledWith({ url })
  await expect(injected.execute('login')).resolves.toBe(false)
  getLoginInfo.mockResolvedValue('{"account":"sample"}')
  await expect(injected.execute('login')).resolves.toBe(true)
  expect(transport.request).not.toHaveBeenCalled()
})
