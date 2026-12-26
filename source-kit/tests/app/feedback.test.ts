// @vitest-environment node
import type { SourceOperations } from '../../src/types/source'
import { afterEach, expect, it, vi } from 'vitest'
import { installApp } from '../../src/app/install'
import { SourceError } from '../../src/core/errors'
import { defineSource } from '../../src/core/source-definition'

const url = 'https://example.org'
function setup(operations: SourceOperations, request = vi.fn(), cookieJar = false) {
  vi.useFakeTimers()
  const messages: string[] = []
  const logs: string[] = []
  const callHandler = async (name: string, value: string) => {
    if (name === 'showToast')
      messages.push(value)
    if (name === 'log')
      logs.push(value)
    if (name === 'http' || name === 'webview' || name === 'startBrowser' || name === 'base64encode')
      return request()
    return null
  }
  const app: Record<string, any> = {
    flutter_inappwebview: { callHandler },
  }
  vi.stubGlobal('window', app)
  installApp(defineSource({
    id: 'feedback',
    cookieJar,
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

const response = {
  method: 'get',
  statusCode: 200,
  statusMessage: '',
  data: '正文',
  body: '',
  headers: {
    vary: ['origin'],
  },
}

const search: SourceOperations['search'] = async (ctx) => {
  await ctx.http.get(url)
  return []
}

it('单源操作超时只交付一次，迟到结果不触发后续请求和提示', async () => {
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
  await vi.advanceTimersByTimeAsync(60000)
  expect(await result).toBe('[]')
  expect(JSON.parse(logs[0])).toMatchObject({
    operation: 'search',
    code: 'timeout',
    field: 'operation.deadline',
    requestId: 1,
  })
  pending.resolve(null)
  await vi.runAllTimersAsync()
  expect(request).toHaveBeenCalledTimes(1)
  expect(messages).toEqual([])
  expect(logs).toHaveLength(1)
  expect(vi.getTimerCount()).toBe(0)
})

it('截止时只关联唯一未完成的请求，排除已完成请求和并发歧义', async () => {
  const pending = Promise.withResolvers<unknown>()
  const request = vi.fn().mockReturnValue(pending.promise)
  const { app, logs } = setup({
    async getContent(ctx) {
      await Promise.all([
        ctx.http.get(url),
        ctx.http.get(`${url}/other`),
      ])
      return ''
    },
  }, request)
  const both = app.content(url)
  await vi.advanceTimersByTimeAsync(60000)
  await both
  expect(JSON.parse(logs[0])).not.toHaveProperty('requestId')

  request.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(response)
  const one = app.content(url)
  await vi.advanceTimersByTimeAsync(60000)
  await one
  expect(JSON.parse(logs[1])).toMatchObject({ field: 'operation.deadline', requestId: 3 })
  pending.resolve(null)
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
  await vi.advanceTimersByTimeAsync(60000)
  expect(await result).toBe('[]')
  pending.resolve()
  await vi.runAllTimersAsync()
  expect(request).not.toHaveBeenCalled()
  expect(messages).toEqual(['源内提示'])
  expect(JSON.parse(logs[1])).toMatchObject({ field: 'operation.deadline' })
  expect(logs).toHaveLength(2)
})

it.each([
  [401, '登录'],
  [403, ''],
  [404, ''],
  [429, '频繁'],
  [503, ''],
  [504, ''],
] as const)('收到 HTTP %i 时仅提示登录或限流，日志脱敏', async (statusCode, reason) => {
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
  expect(messages).toEqual(reason
    ? [
        expect.stringContaining(reason),
      ]
    : [])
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
  expect(messages).toEqual([])
  expect(logs.join()).not.toContain('private')
})

it('预读和目录反复失败、后台登录检查只记日志', async () => {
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
  expect(messages).toEqual([])
  await vi.advanceTimersByTimeAsync(15000)
  await app.chapter(url)
  expect(messages).toEqual([])
  expect(logs).toHaveLength(5)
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
  expect(messages).toEqual([])
  expect(vi.getTimerCount()).toBe(0)
})

it('内嵌页面编码期间也防重入，编码超时释放占用且迟到结果不会打开页面', async () => {
  const encoding = Promise.withResolvers<string>()
  const request = vi.fn().mockReturnValueOnce(encoding.promise).mockResolvedValue('已关闭')
  const { app, messages } = setup({
    getHelp: ctx => ctx.browser.startHtml({ title: '找书', html: '中文' }),
    getContent: ctx => ctx.browser.start({ title: '网页', url }),
  }, request)
  const first = app.gethelp()
  expect(await app.content(url)).toBe('')
  expect(messages).toEqual(['当前已有页面打开，请先返回并关闭上一层页面'])
  await vi.advanceTimersByTimeAsync(60000)
  expect(await first).toBe('')
  expect(await app.content(url)).toBe('已关闭')
  encoding.resolve('5Lit5paH')
  await vi.runAllTimersAsync()
  expect(request).toHaveBeenCalledTimes(2)
})

it('后台主动提示静默，阅读重复提示去重并保留不同原因', async () => {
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
    async getChapters(ctx) {
      ctx.notify('线路配置错误')
      return []
    },
  })
  await app.login()
  await app.filter()
  await Promise.all([
    app.content(url),
    app.content(url),
    app.chapter(url),
  ])
  expect(messages).toEqual(['正文提示', '线路配置错误'])
  await vi.advanceTimersByTimeAsync(15000)
  await app.content(url)
  expect(messages).toEqual(['正文提示', '线路配置错误', '正文提示'])
})

it('前台浏览器启动被拒绝时提示打开失败', async () => {
  const { app, messages } = setup({
    async browse(ctx) {
      await ctx.browser.start({ url, title: '发布页' })
      return []
    },
  }, vi.fn().mockRejectedValue(new Error('private')))
  await app.find(url, 1)
  expect(messages).toEqual(['无法打开网页，请重试'])
})

it('慢速 HTTP、会话和后台 WebView 可等待超过 10 秒', async () => {
  const pending = Promise.withResolvers<void>()
  const request = vi.fn()
    .mockReturnValueOnce(pending.promise.then(() => response))
    .mockReturnValueOnce(pending.promise.then(() => '网页'))
    .mockReturnValueOnce(pending.promise.then(() => JSON.stringify(response)))
  const { app, messages, logs } = setup({
    async getContent(ctx, { chapterId }) {
      if (chapterId === 'webview')
        return ctx.browser.load({ url })
      if (chapterId === 'session')
        return (await ctx.http.getWithSession(url, { page: '/', tokenKey: 'session' })).text
      return (await ctx.http.get(url)).text
    },
  }, request)
  const reading = Promise.all([
    app.content('http'),
    app.content('webview'),
    app.content('session'),
  ])
  await vi.advanceTimersByTimeAsync(35000)
  pending.resolve()
  expect(await reading).toEqual(['正文', '网页', '正文'])
  expect(logs).toEqual([])
  expect(messages).toEqual([])
})

it('同一原生请求独立交付，先到期的调用方不影响后来的等待者', async () => {
  const pending = Promise.withResolvers<typeof response>()
  const request = vi.fn(() => pending.promise)
  const { app, logs } = setup({
    async getContent(ctx) { return (await ctx.http.get(url)).text },
  }, request)
  const first = app.content(url)
  await vi.advanceTimersByTimeAsync(30000)
  const second = app.content(url)
  await vi.advanceTimersByTimeAsync(30000)
  expect(await first).toBe('')
  expect(JSON.parse(logs[0])).toMatchObject({ field: 'operation.deadline', requestId: 1 })
  expect(request).toHaveBeenCalledTimes(1)
  pending.resolve(response)
  expect(await second).toBe('正文')
  expect(logs).toHaveLength(1)
  expect(await app.content(url)).toBe('正文')
  expect(request).toHaveBeenCalledTimes(2)
})

it('连续刷新从首次发起计时，满 60 秒后新旧请求各自交付', async () => {
  const old = Promise.withResolvers<typeof response>()
  const current = Promise.withResolvers<typeof response>()
  const request = vi.fn().mockReturnValueOnce(old.promise).mockReturnValue(current.promise)
  const { app } = setup({
    async getContent(ctx) { return (await ctx.http.get(url)).text },
  }, request)
  const first = app.content(url)
  await vi.advanceTimersByTimeAsync(59999)
  const waiting = app.content(url)
  expect(request).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(await first).toBe('')

  const refresh = app.content(url)
  expect(request).toHaveBeenCalledTimes(2)
  old.resolve({ ...response, data: '旧正文' })
  expect(await waiting).toBe('旧正文')
  const another = app.content(url)
  expect(request).toHaveBeenCalledTimes(2)
  current.resolve({ ...response, data: '新正文' })
  expect(await refresh).toBe('新正文')
  expect(await another).toBe('新正文')
})

it('全部等待者退出后，即使请求仍在复用期内也可重发', async () => {
  const old = Promise.withResolvers<typeof response>()
  const current = Promise.withResolvers<typeof response>()
  const request = vi.fn().mockReturnValueOnce(old.promise).mockReturnValue(current.promise)
  const { app } = setup({
    async search(ctx, { keyword }) {
      if (keyword === 'first')
        await new Promise(resolve => setTimeout(resolve, 10000))
      await ctx.http.get(url)
      return []
    },
  }, request)
  const first = app.search('first', 1)
  await vi.advanceTimersByTimeAsync(60000)
  await first
  const second = app.search('a', 1)
  expect(request).toHaveBeenCalledTimes(2)
  old.resolve(response)
  await vi.advanceTimersByTimeAsync(0)
  const third = app.search('a', 1)
  expect(request).toHaveBeenCalledTimes(2)
  current.resolve(response)
  await Promise.all([second, third])
})

it('不同回调按最终请求头复用 GET，响应头可独立修改', async () => {
  const request = vi.fn().mockResolvedValue(response)
  const { app } = setup({
    async getContent(ctx, { chapterId }) {
      const headers = chapterId === 'first'
        ? { Authorization: 'a', Accept: 'text/plain' }
        : { accept: 'text/plain', authorization: 'a' }
      const result = await ctx.http.get(url, { headers })
      result.headers.vary.push(chapterId)
      return result.headers.vary.join(',')
    },
  }, request)
  expect(await Promise.all([
    app.content('first'),
    app.content('second'),
  ])).toEqual(['origin,first', 'origin,second'])
  expect(request).toHaveBeenCalledTimes(1)
})

it('并发 HEAD 可复用，方法、身份、地址和跳转策略隔离，POST 独立', async () => {
  const request = vi.fn().mockResolvedValue(response)
  const { app, logs } = setup({
    async getContent(ctx, { chapterId }) {
      if (chapterId === 'head')
        return (await ctx.http.head(url)).text
      if (chapterId === 'post')
        return (await ctx.http.post(url)).text
      if (chapterId === 'manual')
        return (await ctx.http.get(url, { followRedirects: false })).text
      if (chapterId === 'a' || chapterId === 'b') {
        return (await ctx.http.get(url, {
          headers: { authorization: chapterId },
        })).text
      }
      return (await ctx.http.get(chapterId)).text
    },
  }, request)
  const chapters = [
    'head',
    'head',
    'post',
    'post',
    'manual',
    'a',
    'b',
    url,
    `${url}/other`,
  ]
  const results = await Promise.all(chapters.map(id => app.content(id)))
  expect(results).toEqual(chapters.map(() => '正文'))
  expect(request).toHaveBeenCalledTimes(8)
  expect(logs).toEqual([])
})

it('并发失败保留各自诊断，下一次请求可以重新获取', async () => {
  const request = vi.fn().mockRejectedValueOnce(new Error('private')).mockResolvedValue(response)
  const { app, logs, messages } = setup({
    async getContent(ctx) { return (await ctx.http.get(url)).text },
  }, request)
  expect(await Promise.all([
    app.content(url),
    app.content(url),
    app.content(url),
  ])).toEqual(['', '', ''])
  expect(request).toHaveBeenCalledTimes(1)
  expect(logs.map(log => JSON.parse(log).requestId)).toEqual([1, 2, 3])
  expect(messages).toEqual([])
  expect(await app.content(url)).toBe('正文')
})

it('隐式 Cookie、WebView 和会话请求各自交给原生', async () => {
  const request = vi.fn().mockResolvedValue(response)
  const { app } = setup({ search }, request, true)
  await Promise.all([
    app.search('a', 1),
    app.search('a', 1),
  ])
  expect(request).toHaveBeenCalledTimes(2)
  const browser = vi.fn().mockResolvedValue(JSON.stringify(response))
  const { app: reader } = setup({
    async getContent(ctx) {
      await ctx.http.getWithSession(url, { page: '/', tokenKey: 'session' })
      return ctx.browser.load({ url })
    },
  }, browser)
  await Promise.all([
    reader.content(url),
    reader.content(url),
  ])
  expect(browser).toHaveBeenCalledTimes(4)
})
