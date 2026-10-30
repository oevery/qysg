// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { AppCache, FlutterJSBridge } from '#src/app/bridge'
import { installApp } from '#src/app/install'
import { AppBrowser, BridgeError } from '#src/app/native'
import { SourceError } from '#src/source-kit/errors'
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

it.each(['alicesw_login_status', 'alicesw_login_time'])('爱丽丝实际装配的辅助缓存 %s 失败不影响已确认登录', async (failedKey) => {
  const callHandler = vi.fn(async (name: string, ...args: unknown[]) => {
    if (name === 'http')
      return { data: '<p>退出登录</p>', statusCode: 200, headers: {}, method: 'get', body: '', statusMessage: '' }
    if (name === 'cache.set' && args[0] === failedKey)
      throw new Error('private native failure')
    return null
  })
  const target: Record<string, any> = { flutter_inappwebview: { callHandler } }
  vi.stubGlobal('window', target)
  installApp(alicesw)
  expect(await target.login()).toBe(true)
  expect(callHandler.mock.calls.filter(([name]) => name === 'http' || name === 'cache.set')).toEqual([
    ['http', 'get', alicesw.url, '', expect.any(String), true, ''],
    ['cache.set', 'alicesw_login_status', 'true'],
    ['cache.set', 'alicesw_login_time', expect.stringMatching(/^\d+$/)],
  ])
})

it.each([null, '', 'a'.repeat(50), 'a'.repeat(51), new Error('private cookie failure')])('爱丽丝实际装配按 Cookie 结果选择登录入口：%s', async (cookie) => {
  const callHandler = vi.fn(async (name: string) => {
    if (name === 'cookie.get') {
      if (cookie instanceof Error)
        throw cookie
      return cookie
    }
    return null
  })
  const target: Record<string, any> = { flutter_inappwebview: { callHandler } }
  vi.stubGlobal('window', target)
  installApp(alicesw)
  expect(await target.getloginurl()).toBe(typeof cookie === 'string' && cookie.length > 50 ? alicesw.url : `${alicesw.url}/login.html`)
  expect(callHandler.mock.calls.filter(([name]) => name === 'cookie.get')).toEqual([['cookie.get', alicesw.url]])
})

it.each(['cancelled', 'budget', 'timeout'] as const)('爱丽丝服务降级不吞 %s 控制错误', async (code) => {
  const transport = {
    async request() {
      return { data: '个人中心', statusCode: 200, headers: {}, method: 'get', body: '', statusMessage: '' }
    },
  }
  for (const field of ['cookie', 'cache'] as const) {
    const error = new SourceError(code, { sourceId: alicesw.id, operation: field === 'cookie' ? 'getloginurl' : 'login', field })
    const runtime = createRuntime(alicesw, {
      transport,
      cookie: { async get() { throw error } },
      cache: { async set() { throw error } },
    })
    await expect(runtime.execute(field === 'cookie' ? 'getloginurl' : 'login')).rejects.toBe(error)
  }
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
