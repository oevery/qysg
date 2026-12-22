// @vitest-environment node
import type { SourceOperations } from '../../src/types/source'
import { afterEach, expect, it, vi } from 'vitest'
import { installApp } from '../../src/app/install'
import { SourceError } from '../../src/source-kit/errors'
import { defineSource } from '../../src/source-kit/source-definition'

const url = 'https://example.org'
function setup(operations: SourceOperations, request = vi.fn()) {
  vi.useFakeTimers()
  const messages: string[] = []
  const logs: string[] = []
  const callHandler = async (name: string, value: string) => {
    if (name === 'showToast')
      messages.push(value)
    if (name === 'log')
      logs.push(value)
    if (name === 'http' || name === 'webview' || name === 'startBrowser')
      return request()
    return null
  }
  const app: Record<string, any> = {
    flutter_inappwebview: { callHandler },
  }
  vi.stubGlobal('window', app)
  installApp(defineSource({
    id: 'feedback',
    name: '验收',
    url,
    operations,
  }))
  return { app, messages, logs }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const search: SourceOperations['search'] = async (ctx) => {
  await ctx.http.get(url)
  return []
}

it('单源请求超时只交付一次，迟到结果不触发后续请求和提示', async () => {
  const pending = Promise.withResolvers<unknown>()
  const request = vi.fn(() => pending.promise)
  const { app, messages, logs } = setup({
    async search(ctx) {
      await ctx.http.get(url)
      ctx.notify('迟到')
      await ctx.http.get(url)
      return []
    },
  }, request)
  const result = app.search('private', 1, 'searchone')
  await vi.advanceTimersByTimeAsync(10000)
  expect(await result).toBe('[]')
  expect(JSON.parse(logs[0])).toMatchObject({
    operation: 'search',
    code: 'timeout',
    field: 'request.deadline',
    requestId: 1,
  })
  pending.resolve(null)
  await vi.runAllTimersAsync()
  expect(request).toHaveBeenCalledTimes(1)
  expect(messages).toEqual(['搜索：加载超时，请检查网络后重试'])
  expect(logs).toHaveLength(1)
  expect(vi.getTimerCount()).toBe(0)
})

it('操作截止后阻止迟到动作，并发回调独立', async () => {
  const pending = Promise.withResolvers<void>()
  const request = vi.fn()
  const { app, messages, logs } = setup({
    async browse(ctx) {
      await pending.promise
      ctx.notify('迟到')
      await ctx.http.get(url)
      return []
    },
    async search(ctx) {
      ctx.notify('源内提示')
      ctx.require(false, 'search.rate')
      return []
    },
  }, request)
  const result = app.find(url, 1)
  expect(await app.search('private', 1, 'searchone')).toBe('[]')
  await vi.advanceTimersByTimeAsync(30000)
  expect(await result).toBe('[]')
  pending.resolve()
  await vi.runAllTimersAsync()
  expect(request).not.toHaveBeenCalled()
  expect(messages).toEqual(['源内提示', '书单：操作超时，请稍后重试'])
  expect(JSON.parse(logs[1])).toMatchObject({ field: 'operation.deadline' })
  expect(logs).toHaveLength(2)
})

it.each([
  [401, '登录'],
  [403, '拒绝访问'],
  [404, '不存在'],
  [429, '频繁'],
  [503, '暂时不可用'],
  [504, '超时'],
] as const)('hTTP %i 提示原因且日志脱敏', async (statusCode, reason) => {
  const request = vi.fn().mockResolvedValue({
    statusCode,
    method: 'get',
    body: '',
    headers: {},
    data: 'private',
    statusMessage: '',
  })
  const { app, logs, messages } = setup({ search }, request)
  expect(await app.search('private', 1, 'searchone')).toBe('[]')
  expect(messages).toEqual([
    expect.stringContaining(reason),
  ])
  expect(JSON.parse(logs[0])).toMatchObject({ code: 'http', statusCode })
  expect([
    ...logs,
    ...messages,
  ].join()).not.toMatch(/private|example.org/)
})

it('聚合、未知环境、取消、正常空结果与已恢复错误均静默', async () => {
  const request = vi.fn().mockRejectedValue(new Error('private'))
  const { app, messages, logs } = setup({
    async search(ctx, { keyword }) {
      if (keyword === 'cancel')
        throw new SourceError('cancelled', { sourceId: 'feedback', operation: 'search' })
      if (keyword === 'retry')
        await ctx.http.get(url).catch(() => null)
      if (keyword === 'network')
        await ctx.http.get(url)
      return []
    },
  }, request)
  for (const keyword of ['cancel', 'retry', 'empty'])
    expect(await app.search(keyword, 1, 'searchone')).toBe('[]')
  for (const env of ['search', 'other', undefined])
    expect(await app.search('network', 1, env)).toBe('[]')
  expect(messages).toEqual([])
  await app.search('network', 1, 'searchone')
  expect(messages).toEqual(['搜索：连接失败，请检查网络后重试'])
  expect(logs.join()).not.toContain('private')
})

it('阅读链路合并连续异常，后台登录检查只记日志', async () => {
  const { app, messages, logs } = setup({
    async getContent() { throw new Error('private') },
    async getChapters() { throw new Error('private') },
    async login() { throw new Error('private') },
  })
  expect(await Promise.all([
    app.content(url),
    app.chapter(url),
    app.content(url),
    app.login(),
  ])).toEqual(['', '[]', '', false])
  expect(logs).toHaveLength(4)
  expect(messages).toEqual(['正文：解析失败，请刷新或更新书源'])
  await vi.advanceTimersByTimeAsync(15000)
  await app.chapter(url)
  expect(messages).toHaveLength(2)
})

it('用户在网页停留不计时，后台 WebView 加载仍有时限', async () => {
  const pending = Promise.withResolvers<string>()
  const { app, messages } = setup({
    getHelp: ctx => ctx.browser.start({ url, title: '设置' }),
    getContent: ctx => ctx.browser.load({ url }),
  }, vi.fn(() => pending.promise))
  const page = app.gethelp()
  const content = app.content(url)
  await vi.advanceTimersByTimeAsync(60000)
  expect(await content).toBe('')
  pending.resolve('已完成')
  expect(await page).toBe('已完成')
  expect(messages).toEqual(['正文：加载超时，请检查网络后重试'])
  expect(vi.getTimerCount()).toBe(0)
})

it('后台主动提示静默，阅读主动提示与公共错误共用间隔', async () => {
  const { app, messages } = setup({
    async login(ctx) {
      ctx.notify('后台')
      return false
    },
    async getSearchFilter(ctx) {
      ctx.notify('筛选')
      return ''
    },
    async getContent(ctx) {
      ctx.notify('正文提示')
      throw new Error('private')
    },
    async getChapters() { throw new Error('private') },
  })
  await app.login()
  await app.filter()
  await Promise.all([
    app.content(url),
    app.content(url),
    app.chapter(url),
  ])
  expect(messages).toEqual(['正文提示'])
  await vi.advanceTimersByTimeAsync(15000)
  await app.chapter(url)
  expect(messages).toEqual(['正文提示', '目录：解析失败，请刷新或更新书源'])
})

it('前台浏览器启动被拒绝时提示打开失败', async () => {
  const { app, messages } = setup({
    async browse(ctx) {
      await ctx.browser.start({ url, title: '发布页' })
      return []
    },
  }, vi.fn().mockRejectedValue(new Error('private')))
  await app.find(url, 1)
  expect(messages).toEqual(['书单：无法打开网页，请重试'])
})
