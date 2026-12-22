// @vitest-environment node
import type { HttpTransport, TransportOptions } from '@oevery/qysg-source-kit'
import { readFileSync } from 'node:fs'
import { SourceError } from '@oevery/qysg-source-kit'
import { createRuntime, replayTransport, runSource } from '@oevery/qysg-source-kit/testing'
import { describe, expect, it, vi } from 'vitest'
import source from '../../src/alicesw'
import { recommended } from '../seeds/alicesw'
import { assertRecordedResult, recordedCases } from './recorded'
import { exchange } from './scenarios'

const base = source.url
const api = `${recommended}/api/v1`
const examples = JSON.parse(fixture('list-examples.json')).data
function fixture(name: string) {
  return readFileSync(new URL(`../fixtures/alicesw/${name}`, import.meta.url), 'utf8')
}
function reply(value: unknown) {
  return {
    method: 'get',
    statusCode: 200,
    headers: {},
    data: JSON.stringify({ data: value }),
    body: '',
    statusMessage: '',
  }
}
function normalizedUrl(address: string) {
  const url = new URL(address, base)
  url.searchParams.sort()
  return url.href
}

describe('alicesw API', () => {
  it.each(recordedCases(source.id))('$name 实录与独立预期', async (input) => {
    const { scenario } = input
    const result = await runSource(source, scenario.operation, scenario.args, { scenario })
    expect(result.status).toBe('success')
    assertRecordedResult(input, result.data)
  })

  it('列表书号可直接读取详情和目录，重新生成导航无需网络', async () => {
    const store = new Map<string, string>()
    const cache = {
      get: async (key: string) => store.get(key) ?? null,
      set: async (key: string, value: string) => store.set(key, value),
    }
    const row = JSON.parse(fixture('info-live-response-2.json')).data
    const pages = new Map<string, unknown>([
      [
        '/api/v1/books',
        {
          books: [row],
        },
      ],
      ['/api/v1/books/47802', row],
      ['/api/v1/books/47802/chapters', JSON.parse(fixture('chapter-live-response-1.json')).data],
    ])
    const request = vi.fn(async (_method: string, address: string) => reply(pages.get(new URL(address).pathname)))
    const runtime = () => createRuntime(source, {
      cache,
      transport: { request },
    })
    const first = runtime()
    const finds = await first.execute('getDiscoveryEntries')
    const category = finds.find(item => item.title === '科幻')!
    const [book] = await first.execute('browse', { url: category.url!, page: 2 })
    expect(await first.execute('getBook', { bookUrl: book.bookUrl })).toMatchObject({ name: row.title, tocUrl: book.tocUrl })
    expect(await first.execute('getChapters', { tocUrl: book.tocUrl })).toHaveLength(99)
    request.mockClear()
    expect(await runtime().execute('getDiscoveryEntries')).toEqual(finds)
    expect(request).not.toHaveBeenCalled()
    expect(store.size).toBe(0)
  })

  it('两层发现按顺序展示全站榜和全部分类周榜，各入口保留筛选条件翻页', async () => {
    const responses = new Map(Object.entries({
      '/api/v1/books?category_id=25&sort_by=last_chapter_at&sort_order=desc&page=2&page_size=12': examples.category2,
      '/api/v1/books?category_id=25&sort_by=last_chapter_at&sort_order=desc&page=36&page_size=12': examples['category-past-end'],
      '/api/v1/books?sort_by=last_chapter_at&sort_order=desc&page=1&page_size=12': examples.latest,
      '/api/v1/operations/blocks/18/books?period=day&page=2&page_size=12': examples.rank2,
      '/api/v1/operations/blocks/18/books?period=week&category_id=25&page=2&page_size=12': { books: [] },
      '/api/v1/search/books?q=%E6%98%8E%E6%9C%88&sort=relevance&page=2&page_size=12': examples.search2,
      '/api/v1/search/books?q=missing&sort=relevance&page=1&page_size=12': examples['empty-search'],
    }).map(([path, body]) => {
      const url = new URL(path, recommended)
      url.searchParams.set('zh', 'hans')
      return [
        normalizedUrl(url.href),
        body,
      ] as const
    }))
    const request = vi.fn(async (_method: string, address: string) => {
      const response = responses.get(normalizedUrl(address))
      if (!response)
        throw new Error('缺少匹配的请求样本')
      return reply(response)
    })
    const runtime = createRuntime(source, {
      transport: { request },
    })
    const finds = await runtime.execute('getDiscoveryEntries')
    expect(request).not.toHaveBeenCalled()
    expect(finds.filter(item => item.kind === 'group').map(item => item.title)).toEqual(['排行榜', '分类周榜', '分类'])
    const categoryNames = examples.categories.filter((item: { id: number }) => item.id !== 8).map((item: { name: string }) => item.name)
    const titles = finds.map(item => item.title)
    const globalRankings = [
      '热度周榜',
      '新书周榜',
      '飙升周榜',
      '收藏总榜',
      '字数榜',
      '热度日榜',
      '热度月榜',
    ]
    expect(finds.find(item => item.kind === 'list' || item.kind === 'webview')?.title).toBe('热度周榜')
    expect(titles.slice(titles.indexOf('恢复默认') + 1, titles.indexOf('分类周榜'))).toEqual(globalRankings)
    expect(titles.slice(titles.indexOf('分类周榜') + 1, titles.indexOf('分类'))).toEqual([
      ...categoryNames.map((name: string) => `${name}周榜`),
    ])
    expect(titles.slice(titles.indexOf('分类') + 1)).toEqual(['全部', ...categoryNames])
    const urlFor = (title: string) => finds.find(item => item.title === title)!.url!
    expect(await runtime.execute('browse', {
      url: urlFor('科幻周榜'),
      page: 2,
    })).toEqual([])
    expect(normalizedUrl(request.mock.lastCall![1])).toBe(normalizedUrl(`${api}/operations/blocks/18/books?period=week&category_id=25&page=2&page_size=12&zh=hans`))
    for (const [title, page, number] of [
      ['科幻', 2, 647865],
      ['热度日榜', 2, 664801],
      ['全部', 1, 980071],
    ] as const) {
      const [first] = await runtime.execute('browse', {
        url: urlFor(title),
        page,
      })
      expect(first.bookUrl).toBe(`${base}/books/${number}`)
    }
    expect(await runtime.execute('browse', {
      url: urlFor('科幻'),
      page: 36,
    })).toEqual([])
    expect((await runtime.execute('search', { keyword: '明月', page: 2 }))[0].bookUrl).toBe(`${base}/books/209653`)
    expect(await runtime.execute('search', { keyword: 'missing', page: 1 })).toEqual([])
  })

  it('切线后复用原书和章节标识，按实际原点读取会话与票据，恢复只清除线路', async () => {
    const stored = new Map([
      ['LoginInfo', 'keep'],
    ])
    const cache = {
      get: async (key: string) => stored.get(key) ?? null,
      set: async (key: string, value: string) => stored.set(key, value),
      remove: async (key: string) => stored.delete(key),
    }
    const tickets: string[] = []
    const sessions: string[] = []
    const runtime = createRuntime(source, {
      cache,
      notify: vi.fn(),
      refreshExplore: async () => {},
      sessionRequest: async (_, url, session) => {
        expect(session.origin).toBe(new URL(url).origin)
        sessions.push(new URL(url).origin)
        return null
      },
      transport: {
        async request(method, url, opts) {
          const { origin, pathname } = new URL(url)
          if (pathname.endsWith('/reader/ticket')) {
            tickets.push(origin)
            return {
              ...reply({ token: origin, expires_in: 600 }),
              method,
            }
          }
          if (pathname.endsWith('/chapters/71323298')) {
            expect(opts?.followRedirects).toBe(false)
            expect(opts?.headers?.['x-reader-token']).toBe(origin)
            return reply({ can_read: true, content: '测试' })
          }
          if (pathname.endsWith('/chapters')) {
            return reply([
              { chapter_no: 71323298, title: '测试', is_free: true },
            ])
          }
          return reply({
            items: [
              {
                id: 47802,
                book_no: 766346,
                title: '测试',
                cover_url: `${base}/cover.jpg`,
              },
            ],
          })
        },
      },
    })
    const backup1 = 'https://www.alicesw5.homes'
    const backup2 = 'https://www.alicesw8.homes'
    const custom = 'https://mirror.example'
    for (const [route, origin] of [
      ['01 大陆推荐地址', recommended],
      ['02 海外永久地址', base],
      ['03 大陆备用地址', backup1],
      ['04 大陆备用地址', backup2],
      ['自定义', custom],
      ['01 大陆推荐地址', recommended],
    ]) {
      stored.set('访问线路', route)
      stored.set('自定义地址', `${custom}/`)
      const [book] = await runtime.execute('search', { keyword: '测试', page: 1 })
      expect(book.bookUrl).toBe(`${base}/books/766346`)
      expect(book.coverUrl).toBe(`${origin}/cover.jpg`)
      expect(book.tocUrl).toBe(`${base}/api/v1/books/47802/chapters?zh=hans`)
      const [chapter] = await runtime.execute('getChapters', { tocUrl: book.tocUrl })
      expect(chapter.chapterId).toBe(`${base}/read/71323298`)
      expect(await runtime.execute('getContent', { chapterId: chapter.chapterId })).toBe('测试')
      expect(sessions.slice(-2)).toEqual([origin, origin])
    }
    expect(tickets).toEqual([
      recommended,
      base,
      backup1,
      backup2,
      custom,
    ])
    const reads = vi.spyOn(cache, 'get')
    await runtime.action('resetRoute', '')
    expect(reads.mock.calls.length).toBeLessThanOrEqual(4)
    expect(stored.has('访问线路')).toBe(false)
    expect(stored.has('自定义地址')).toBe(false)
    expect(stored.get('LoginInfo')).toBe('keep')
    expect(stored.size).toBe(6)
    const entries = await runtime.execute('getDiscoveryEntries')
    expect(entries[1]).toMatchObject({
      default: '01 大陆推荐地址',
      options: [
        '01 大陆推荐地址',
        '02 海外永久地址',
        '03 大陆备用地址',
        '04 大陆备用地址',
      ],
    })
  })

  it('非法自定义地址不发请求，发现保留修复入口', async () => {
    const request = vi.fn()
    for (const address of [
      '',
      'http://a.test',
      'https://a.test/path',
      'https://a.test?x',
      'https://user@a.test',
      'https://a.test#x',
    ]) {
      const runtime = createRuntime(source, {
        cache: {
          get: async key => key === '访问线路'
            ? '自定义'
            : address,
        },
        transport: { request },
      })
      await expect(runtime.execute('search', { keyword: '测试', page: 1 })).rejects.toMatchObject({
        context: { field: 'route.address' },
      })
      const entries = await runtime.execute('getDiscoveryEntries')
      expect(entries[1]).toMatchObject({
        default: '自定义',
        options: [
          '01 大陆推荐地址',
          '02 海外永久地址',
          '03 大陆备用地址',
          '04 大陆备用地址',
          '自定义',
        ],
      })
      expect(entries[2]).toMatchObject({ kind: 'button', title: '修复自定义地址' })
    }
    expect(request).not.toHaveBeenCalled()
  })

  it('详情保留简介换行，标签链接去重并安全编码，同一响应提供更新信息', async () => {
    const row = {
      id: 10,
      book_no: 20,
      title: '测试',
      category: { id: 18, name: '系统' },
      author_name: 'A B',
      synopsis: '<正文>\n\n下一段',
      last_chapter_at: '2026-10-29T10:43:36+08:00',
      chapter_count: 26,
    }
    const tags = [
      { name: '系统' },
      { name: ' A&B ' },
      { name: 'A&B' },
      { name: '隐藏', is_active: false },
    ]
    const request = vi.fn().mockResolvedValueOnce(reply({ ...row, tags })).mockResolvedValueOnce(reply({
      ...row,
      category: { name: '系统' },
    }))
    const runtime = createRuntime(source, {
      transport: { request },
    })
    const url = `${base}/api/v1/books/10`
    const book = await runtime.execute('getBook', { bookUrl: url })
    expect(book.kind).toBe('系统')
    const intro = (book.intro as { html: string }).html
    expect(intro).toContain('&lt;正文&gt;<br>下一段')
    expect(intro).toContain('2026-10-29 10:43 · 共 26 章')
    expect(Array.from(intro.matchAll(/href="([^"]+)"[^>]*>([^<]+)<\/a>/g), match => match.slice(1))).toEqual([
      [`${recommended}/search?q=A%20B&amp;scope=author`, 'A B'],
      [`${recommended}/search?category=18`, '系统'],
      [`${recommended}/search?tag=A%26B`, 'A&amp;B'],
    ])
    const plain = await runtime.execute('getBook', { bookUrl: url })
    expect(plain.intro).toEqual({
      html: expect.stringContaining('分类</b>&ensp;系统'),
    })
    expect(plain.intro).toEqual({
      html: expect.stringContaining('书评 @onclick:qysgAction('),
    })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('公开目录 47596 一次返回 16 章，并将免费未解锁的章节标记为免费', async () => {
    const url = `${api}/books/47596/chapters?zh=hans`
    const transport = replayTransport({
      version: 1,
      sourceId: source.id,
      operation: 'chapter',
      args: [url],
      provenance: 'synthetic',
      exchanges: [
        exchange('get', url, fixture('catalog-47596.json')),
      ],
    })
    const runtime = createRuntime(source, { transport })
    const chapters = await runtime.execute('getChapters', {
      tocUrl: url.replace(recommended, base),
    })
    transport.finish()
    expect(chapters).toHaveLength(16)
    expect(chapters[0]).toMatchObject({
      chapterId: `${base}/read/58166416`,
      tag: '10,450 字 · 2026-02-21 15:01',
      isVip: false,
      index: 0,
    })
    expect(chapters[15]).toMatchObject({ chapterId: `${base}/read/50091681`, index: 15 })
  })

  it('旧发现地址按周期、分类和实际页码请求 API', async () => {
    const request = vi.fn(async (_method: string, _address: string) => reply(examples.rank2))
    const runtime = createRuntime(source, {
      transport: { request },
    })
    const cases = [
      ...['day', 'week', 'month'].map(period => [`/other/rank_hits/order/hits_${period}.html`, `/operations/blocks/18/books?period=${period}`]),
      ['/other/rank_hits/order/hits.html', '/books?sort_by=view_count&sort_order=desc'],
      ['/lists/71.html?page={{page}}', '/books?category_id=25'],
    ]
    for (const [old, current] of cases) {
      await runtime.execute('browse', { url: base + old, page: 2 })
      expect(normalizedUrl(request.mock.lastCall![1])).toBe(normalizedUrl(`${api}${current}&page=2&page_size=12&zh=hans`))
    }
    expect(await runtime.execute('browse', { url: `${base}/lists/67.html`, page: 1 })).toEqual([])
    await expect(runtime.execute('browse', { url: 'https://example.org/other/rank_hits/order/hits_day.html', page: 1 })).rejects.toMatchObject({
      context: { field: 'find.url' },
    })
    expect(request).toHaveBeenCalledTimes(cases.length)
  })

  it('线路缓存读取失败时保留静态导航和修复入口，书单请求仍需确认线路', async () => {
    const request = vi.fn()
    const notify = vi.fn()
    const runtime = createRuntime(source, {
      cache: {
        async get() {
          throw new Error('read failed')
        },
      },
      notify,
      transport: { request },
    })
    const entries = await runtime.execute('getDiscoveryEntries')
    const lists = entries.filter(entry => entry.kind === 'list')
    expect(lists).toHaveLength(62)
    expect(entries.some(entry => entry.kind === 'select')).toBe(false)
    expect(entries.filter(entry => entry.kind === 'button').map(entry => entry.title)).toEqual(['书源设置', '官方发布页', '恢复默认'])
    expect(notify).toHaveBeenCalledExactlyOnceWith('无法读取线路设置，请刷新发现页重试')
    await expect(runtime.execute('browse', { url: lists[0].url, page: 1 })).rejects.toMatchObject({
      code: 'transport',
      context: { field: 'cache' },
    })
    expect(request).not.toHaveBeenCalled()
  })

  it.each(['cancelled', 'budget', 'timeout'] as const)('缓存读取不能吞掉 %s', async (code) => {
    const error = new SourceError(code, { sourceId: source.id, operation: 'getDiscoveryEntries', field: 'cache' })
    const request = vi.fn()
    const runtime = createRuntime(source, {
      cache: {
        async get() {
          throw error
        },
        set: vi.fn(),
      },
      transport: { request },
    })
    await expect(runtime.execute('getDiscoveryEntries')).rejects.toBe(error)
    expect(request).not.toHaveBeenCalled()
  })

  it('旧书架读取章节时沿 canonical 找到新版 API', async () => {
    const legacy = `${base}/other/chapters/id/49989.html`
    const target = `${base}/books/766346`
    const entries = [
      exchange('get', legacy.replace(base, recommended), `<link rel="canonical" href="${target}">`),
      exchange('get', `${api}/books/by-no/766346?zh=hans`, fixture('info-live-response-1.json')),
      exchange('get', `${api}/books/47802/chapters?zh=hans`, fixture('chapter-live-response-1.json')),
    ]
    const result = await runSource(source, 'chapter', [legacy], {
      scenario: {
        version: 1,
        sourceId: source.id,
        operation: 'chapter',
        args: [legacy],
        provenance: 'synthetic',
        exchanges: entries,
      },
    })
    expect(result.status).toBe('success')
    expect(result.data).toHaveLength(99)
  })

  it('旧书架读取正文时沿 canonical 找到新版 API', async () => {
    const legacy = `${base}/book/51226/7c7c49563a3ec.html`
    const target = `${base}/read/71323298`
    const ticket = JSON.stringify({
      code: 200,
      data: { token: 'test-ticket', expires_in: 1200 },
    })
    const chapter = JSON.stringify({
      code: 200,
      data: {
        can_read: true,
        content: '',
        content_encoded: 'LvVsD8dZVrpZKPMpnsdZAhI2oQuSPGUbQk3WDmuaHYABOmP9XwRlDlw5OXBnD6qlbK9Q90dhwlvk8n46hRo0LmfyKX8Oc1dOeDE=',
        content_nonce: '0123456789abcdef0123456789abcdef',
      },
    })
    const entries = [
      exchange('get', legacy.replace(base, recommended), `<link rel="canonical" href="${target}">`),
      exchange('post', `${api}/reader/ticket`, ticket, {
        contentType: 'application/json; charset=utf-8',
        headers: { 'X-Reader-Client': 'web-reader-1' },
        dynamicBody: true,
      }),
      exchange('get', `${api}/chapters/71323298?zh=hans`, chapter, {
        followRedirects: false,
        headers: { 'X-Reader-Token': 'test-ticket', 'X-Reader-Shield': '1' },
      }),
    ]
    const scenario = {
      version: 1,
      sourceId: source.id,
      operation: 'content',
      args: [legacy],
      provenance: 'synthetic',
      exchanges: entries,
    }
    const result = await runSource(source, 'content', [legacy], { scenario })
    expect(result.status).toBe('success')
    expect(result.data).toBe('第一段：求仙。\r\n\r\n第二段：长生😀\r\n\r\n第三段 <b>不是标签</b>')
  })

  const ticketKey = `alicesw:v1:reader-ticket:${recommended}`
  const chapterId = `${base}/read/71323298`
  const expectedText = '缓存票据正文。\r\n\r\n第二行。'

  function reader() {
    const cached = 'K+T0lifrdIb/FAPgg42nqeYyAyEDO64kgME0i4rxUoJiFA=='
    const fresh = 'a+q+ytQaSuM32VslwKE6Aetzu/7w7M0swdvnTpd9lSEDpA=='
    const nonce = 'fedcba9876543210fedcba9876543210'
    const store = new Map<string, string>()
    const cache = {
      get: async (key: string) => store.get(key) ?? null,
      set: async (key: string, value: string) => store.set(key, value),
    }
    const requests: (TransportOptions & { method: string })[] = []
    const denied = new Set<string>()
    const transport: HttpTransport = {
      async request(method, url, opts) {
        requests.push({ method, ...opts })
        if (url.endsWith('/reader/ticket')) {
          return {
            ...reply({ token: 'fresh-ticket', expires_in: 1200 }),
            method,
          }
        }
        const token = opts?.headers?.['x-reader-token'] ?? ''
        if (denied.has(token)) {
          return {
            ...reply(null),
            statusCode: 403,
          }
        }
        const encoded = token === 'cached-ticket'
          ? cached
          : fresh
        return reply({ can_read: true, content_encoded: encoded, content_nonce: nonce })
      },
    }
    const read = () => createRuntime(source, { transport, cache }).execute('getContent', { chapterId })
    const seed = (ttl: number) => store.set(ticketKey, JSON.stringify({ token: 'cached-ticket', expiresAt: Date.now() + ttl }))
    return { read, requests, seed, denied, store }
  }

  it('票据在有效期内复用缓存，临近过期时刷新并解码正文', async () => {
    const { read, requests, seed, store } = reader()
    seed(600_000)
    expect(await read()).toBe(expectedText)
    expect(requests).toHaveLength(1)
    expect(requests[0].headers).toEqual({ 'x-reader-token': 'cached-ticket', 'x-reader-shield': '1' })
    seed(30_000)
    expect(await read()).toBe(expectedText)
    expect(requests.map(item => item.method)).toEqual(['get', 'post', 'get'])
    expect(requests[1].contentType).toBe('application/json; charset=utf-8')
    expect(requests[2].headers?.['x-reader-token']).toBe('fresh-ticket')
    expect(JSON.parse(store.get(ticketKey)!)).toMatchObject({ token: 'fresh-ticket' })
  })

  it('票据请求按官网默认算法签名', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1700000000000)
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes: Uint8Array) => {
        bytes.set([0, 17, 34, 51, 68, 85, 102, 119])
        return bytes
      },
    })
    try {
      const { read, requests } = reader()
      expect(await read()).toBe(expectedText)
      expect(JSON.parse(requests[0].body!)).toEqual({ ts: 1700000000, nonce: '0011223344556677', sig: 'd688305f98ae2c5e' })
    }
    finally {
      now.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('读者票据失效返回 403 时刷新一次，仍失败则保留 HTTP 诊断', async () => {
    const { read, requests, seed, denied } = reader()
    seed(600_000)
    denied.add('cached-ticket')
    expect(await read()).toBe(expectedText)
    denied.add('fresh-ticket')
    await expect(read()).rejects.toMatchObject({
      code: 'http',
      context: { statusCode: 403 },
    })
    expect(requests.map(item => item.method)).toEqual([
      'get',
      'post',
      'get',
      'get',
      'post',
      'get',
    ])
  })

  it('不可读章节即便含提示也不能当正文返回', async () => {
    const result = await runSource(source, 'content', [`${base}/read/123`], {
      transport: {
        request: async (_method, address) => address.endsWith('/reader/ticket')
          ? reply({ token: 'test-ticket', expires_in: 1200 })
          : reply({ can_read: false, content: '登录后阅读' }),
      },
    })
    expect(result.diagnostic).toMatchObject({ code: 'parse', field: 'content.access' })
  })

  it('编码正文损坏时报告正文解析失败', async () => {
    const result = await runSource(source, 'content', [`${base}/read/123`], {
      transport: {
        request: async (_method, address) => address.endsWith('/reader/ticket')
          ? reply({ token: 'test-ticket', expires_in: 1200 })
          : reply({
              can_read: true,
              content: '',
              content_encoded: '%%%',
              content_nonce: 'fedcba9876543210fedcba9876543210',
            }),
      },
    })
    expect(result.diagnostic).toMatchObject({ code: 'parse', field: 'content.decode' })
  })
})
