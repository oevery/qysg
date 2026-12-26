// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { AppCache, encodeGbkField } from '../../src/app/bridge'
import { installApp } from '../../src/app/install'
import { AppBrowser, BridgeError } from '../../src/app/native'
import { createRuntime } from '../../src/core/runtime'
import { defineSource } from '../../src/core/source-definition'
import { EncodingError } from '../../src/index'

afterEach(() => vi.unstubAllGlobals())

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

it('同一安装实例在全屏返回前拒绝再次打开，独立实例和半屏仍能使用，失败后可重试', async () => {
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
  expect(callHandler).toHaveBeenCalledWith('showToast', '当前已有页面打开，请先返回并关闭上一层页面')
  await invoke('sheet')
  expect(callHandler).toHaveBeenCalledWith('startBrowserDp', url, '评论')
  installApp(source)
  await target.qysgAction(JSON.stringify(['link', '']))
  expect(callHandler).toHaveBeenCalledWith('startBrowserWithShouldOverrideUrlLoading', url, '网页', '{}')
  closed.reject(new Error('native rejected'))
  await pending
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
