// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { AppCache, FlutterJSBridge } from '#src/app/bridge'
import { installApp } from '#src/app/install'
import { AppBrowser, BridgeError } from '#src/app/native'
import { createRuntime } from '#src/source-kit/runtime'
import { defineSource } from '#src/source-kit/source-definition'
import alicesw from '#src/sources/alicesw'

afterEach(() => vi.unstubAllGlobals())

it('浏览器命名参数与兼容入口保持原生位置及序列化', async () => {
  const callHandler = vi.fn().mockResolvedValue('result')
  vi.stubGlobal('window', { flutter_inappwebview: { callHandler } })
  const browser = new AppBrowser()
  expect(await browser.load({ url: 'https://example.com', capture: { kind: 'source', pattern: '/chapter/' } })).toBe('result')
  expect(callHandler).toHaveBeenLastCalledWith('webview', 'https://example.com', '', '', '', '{}', '', '/chapter/')
  await new FlutterJSBridge().webViewGetOverrideUrl('url', 'script', 'html', 'body', { Referer: 'ref' }, 'pattern')
  expect(callHandler).toHaveBeenLastCalledWith('webview', 'url', 'script', 'html', 'body', '{"Referer":"ref"}', 'pattern', '')
  await browser.start({ url: 'url', title: 'title', intercept: true })
  expect(callHandler).toHaveBeenLastCalledWith('startBrowserWithShouldOverrideUrlLoading', 'url', 'title', '{}')
  await browser.open('url', { mimeType: 'text/html' })
  expect(callHandler).toHaveBeenLastCalledWith('openurl', 'url', 'text/html')
})

it('严格 SDK 区分不可用和拒绝，兼容入口保留原兜底', async () => {
  await expect(new AppBrowser().open('url')).rejects.toMatchObject({ code: 'unavailable', handler: 'openurl' })
  const cause = new Error('private credential')
  vi.stubGlobal('window', { flutter_inappwebview: { callHandler: vi.fn().mockRejectedValue(cause) } })
  const error = await new AppCache({ failure: 'throw' }).get('secret').catch(error => error)
  expect(error).toBeInstanceOf(BridgeError)
  expect(error.cause).toBe(cause)
  expect(error.diagnostic()).toEqual({ code: 'call', handler: 'cache.get' })
  expect(JSON.stringify(error.diagnostic())).not.toContain('secret')
  await expect(new AppCache().get('secret')).resolves.toBeNull()
  await expect(new FlutterJSBridge().openUrl('url')).resolves.toBe(false)
})

it('真实装配不会把缓存写失败当作登录成功，原生正常空返回仍允许成功', async () => {
  let fail = true
  const calls: string[] = []
  const target: Record<string, any> = {
    flutter_inappwebview: { callHandler: async (name: string, arg: string) => {
      if (name === 'cache.set' && fail)
        throw new Error('private native failure')
      if (name === 'log')
        calls.push(arg)
      return null
    } },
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
  const source = defineSource({ ...alicesw, operations: {
    async gethelp(ctx) {
      const previous = ctx.cache.memory.get('last') ?? 'cold'
      ctx.cache.memory.set('last', 'warm')
      return `${previous}/${await ctx.cache.get('key')}`
    },
  } })
  const transport = { request: vi.fn() }
  const cache = { get: vi.fn().mockResolvedValue(null), set: vi.fn() }
  const runtime = createRuntime(source, { transport, cache })
  expect(await runtime.execute('gethelp')).toBe('cold/null')
  cache.get.mockResolvedValue('stored')
  expect(await runtime.execute('gethelp')).toBe('warm/stored')
  expect(await createRuntime(source, { transport, cache }).execute('gethelp')).toBe('cold/stored')
  await expect(createRuntime(source, { transport }).execute('gethelp')).rejects.toMatchObject({ code: 'unsupported', context: { field: 'cache' } })
  cache.get.mockRejectedValue(new Error('read failure'))
  await expect(runtime.execute('gethelp')).rejects.toMatchObject({ code: 'transport', context: { field: 'cache' } })
})

it('重新安装书源后复用原生发现缓存，存储失败时仍返回在线导航', async () => {
  const stored = new Map<string, string>()
  let unavailable = false
  const callHandler = vi.fn(async (name: string, key: string, value: string) => {
    if (name === 'http') {
      const items = value.includes('/categories') ? [{ name: '科幻', id: 25 }] : [{ title: '字数榜', periods: [], id: 22 }]
      return { data: JSON.stringify({ data: items.map(item => ({ ...item, sort_order: 1, is_active: true })) }), statusCode: 200, headers: {}, method: 'get', body: '', statusMessage: '' }
    }
    if (unavailable && name.startsWith('cache.'))
      throw new Error('storage unavailable')
    if (name === 'cache.get')
      return stored.get(key) ?? null
    if (name === 'cache.set')
      stored.set(key, value)
    return null
  })
  const install = () => {
    const target: Record<string, any> = { flutter_inappwebview: { callHandler } }
    vi.stubGlobal('window', target)
    installApp(alicesw)
    return target
  }
  const cold = await install().getfinds()
  expect(JSON.parse(cold).map((item: { title: string }) => item.title)).toContain('科幻')
  expect(await install().getfinds()).toBe(cold)
  expect(callHandler.mock.calls.filter(([name]) => name === 'http')).toHaveLength(2)
  unavailable = true
  expect(await install().getfinds()).toBe(cold)
  expect(callHandler.mock.calls.filter(([name]) => name === 'http')).toHaveLength(4)
})

it('爱丽丝实际装配不降级登录 HTTP 失败，也不写入成功缓存', async () => {
  const callHandler = vi.fn(async (name: string, ..._args: unknown[]) => {
    if (name === 'http')
      return { data: '个人中心', statusCode: 503, headers: {}, method: 'get', body: '', statusMessage: '' }
    return null
  })
  const target: Record<string, any> = { flutter_inappwebview: { callHandler } }
  vi.stubGlobal('window', target)
  installApp(alicesw)
  expect(await target.login()).toBe(false)
  expect(callHandler.mock.calls.some(([name]) => name === 'cache.set')).toBe(false)
  const log = callHandler.mock.calls.find(([name]) => name === 'log')!
  expect(JSON.parse(log[1] as string)).toMatchObject({ code: 'http', statusCode: 503, operation: 'login', requestId: 1 })
})
