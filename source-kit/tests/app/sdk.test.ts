// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { AppCache } from '../../src/app/bridge'
import { installApp } from '../../src/app/install'
import { AppBrowser, BridgeError } from '../../src/app/native'
import { createRuntime } from '../../src/source-kit/runtime'
import { defineSource } from '../../src/source-kit/source-definition'

afterEach(() => vi.unstubAllGlobals())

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
