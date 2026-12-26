// @vitest-environment node
import { readFileSync } from 'node:fs'
import { SourceError } from '@oevery/qysg-source-kit'
import { createRuntime, replaySource, replayTransport, runSource } from '@oevery/qysg-source-kit/testing'
import { Window } from 'happy-dom'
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
    const result = await replaySource(source, scenario)
    expect(result.status).toBe('success')
    assertRecordedResult(input, result.data)
    if (input.name === 'content-illustrated') {
      const [article, button] = String(result.data).split('\r\n<img src="data:image/svg+xml;base64,')
      expect(button).toContain('qysgAction')
      const blocks = article.split('\r\n\r\n')
      expect(blocks.flatMap((block, index) => block.includes('<img')
        ? [index]
        : [])).toEqual([281, 283])
      expect(blocks[281]).toBe('<img src="https://img.321cdn.com/api/v1/media/93664335820d62fe33a8253e" />')
      expect(blocks[283]).toBe('<img src="https://img.321cdn.com/api/v1/media/ce0c325eadee199b6a9e5b43" />')
    }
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
    const category = finds.find(item => item.title === '最近更新')!
    const [book] = await first.execute('browse', { url: category.url!, page: 2 })
    expect(await first.execute('getBook', { bookUrl: book.bookUrl })).toMatchObject({ name: row.title, tocUrl: book.tocUrl })
    expect(await first.execute('getChapters', { tocUrl: book.tocUrl })).toHaveLength(99)
    request.mockClear()
    expect(await runtime().execute('getDiscoveryEntries')).toEqual(finds)
    expect(request).not.toHaveBeenCalled()
    expect(store.size).toBe(0)
  })

  it('发现提供三个页面和常用书单，已有分类与榜单地址保留条件翻页', async () => {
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
    expect(finds.filter(item => item.kind === 'group').map(item => item.title)).toEqual(['发现', '快捷访问'])
    const titles = finds.map(item => item.title)
    expect(titles.slice(titles.indexOf('恢复默认') + 1)).toEqual([
      '找书',
      '作品榜',
      '作者榜',
      '快捷访问',
      '热度周榜',
      '飙升周榜',
      '最近更新',
    ])
    const urls: Record<string, string> = {
      科幻: `${base}/api/v1/books?category_id=25&sort_by=last_chapter_at&sort_order=desc&page={{page}}&page_size=12&zh=hans`,
      科幻周榜: `${base}/api/v1/operations/blocks/18/books?period=week&category_id=25&page={{page}}&page_size=12&zh=hans`,
      热度日榜: `${base}/api/v1/operations/blocks/18/books?period=day&page={{page}}&page_size=12&zh=hans`,
      最近更新: finds.find(item => item.title === '最近更新')!.url!,
    }
    const urlFor = (title: string) => urls[title]
    expect(await runtime.execute('browse', {
      url: urlFor('科幻周榜'),
      page: 2,
    })).toEqual([])
    expect(normalizedUrl(request.mock.lastCall![1])).toBe(normalizedUrl(`${api}/operations/blocks/18/books?period=week&category_id=25&page=2&page_size=12&zh=hans`))
    for (const [title, page, number] of [
      ['科幻', 2, 647865],
      ['热度日榜', 2, 664801],
      ['最近更新', 1, 980071],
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

  it('切线后复用原书和章节标识，按实际原点读取目录与票据，恢复只清除线路', async () => {
    const stored = new Map([
      ['LoginInfo', 'keep'],
    ])
    const cache = {
      get: async (key: string) => stored.get(key) ?? null,
      set: async (key: string, value: string) => stored.set(key, value),
      remove: async (key: string) => stored.delete(key),
    }
    const dom = new Window()
    const tickets: string[] = []
    const sessions: string[] = []
    const runtime = createRuntime(source, {
      cache,
      document: dom.document as unknown as Document,
      notify: vi.fn(),
      refreshExplore: async () => {},
      sessionRequest: async (_, url, session) => {
        expect(session.origin).toBe(new URL(url).origin)
        sessions.push(new URL(url).origin)
        return null
      },
      transport: {
        async request(_method, url) {
          const { pathname } = new URL(url)
          if (pathname.endsWith('/reader/ticket')) {
            tickets.push(new URL(url).origin)
            return reply({ token: 'test' })
          }
          if (pathname.endsWith('/chapters/71323298'))
            return reply({ can_read: true, content: '测试' })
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
      expect(await runtime.execute('getContent', { chapterId: chapter.chapterId })).toMatch(/^测试\r\n<img /)
      expect(sessions.at(-1)).toBe(origin)
    }
    expect(tickets).toEqual([
      recommended,
      base,
      backup1,
      backup2,
      custom,
    ])
    await dom.happyDOM.close()
    const reads = vi.spyOn(cache, 'get')
    await runtime.action('resetRoute', '')
    expect(reads.mock.calls.length).toBeLessThanOrEqual(4)
    expect(stored.has('访问线路')).toBe(false)
    expect(stored.has('自定义地址')).toBe(false)
    expect(stored.get('LoginInfo')).toBe('keep')
    expect(stored.size).toBe(1)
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
        exchange('get', url, fixture('catalog-47596.json'), { followRedirects: false }),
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
    expect(lists).toHaveLength(3)
    expect(entries.some(entry => entry.kind === 'select')).toBe(false)
    expect(entries.filter(entry => entry.kind === 'button').map(entry => entry.title)).toEqual([
      '书源设置',
      '官方发布页',
      '恢复默认',
      '找书',
      '作品榜',
      '作者榜',
    ])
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
      exchange('get', `${api}/books/47802/chapters?zh=hans`, fixture('chapter-live-response-1.json'), { followRedirects: false }),
    ]
    const result = await runSource(source, 'getChapters', { tocUrl: legacy }, {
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

  it('旧书架正文沿 canonical 找到当前线路章节接口', async () => {
    const legacy = `${base}/book/51226/7c7c49563a3ec.html`
    const { scenario } = recordedCases(source.id).find(input => input.name === 'content-live')!
    const result = await runSource(source, 'getContent', { chapterId: legacy }, {
      scenario: {
        ...scenario,
        args: [legacy],
        exchanges: [
          exchange('get', legacy.replace(base, recommended), `<link rel="canonical" href="${base}/read/71323298">`),
          ...scenario.exchanges,
        ],
      },
    })
    expect(result.status).toBe('success')
    expect(result.requests.map(item => item.method)).toEqual(['get', 'post', 'get'])
  })

  it.each([
    [403, '{"message":"READER_TICKET_REQUIRED"}', 'chapter.read'],
    [403, '非 JSON 错误页', 'chapter.read'],
    [500, '{}', 'chapter.read'],
    [200, '{"data":{}}', 'chapter.can_read'],
    [200, '{"data":{"can_read":true,"content_encoded":"!","content_nonce":"test"}}', 'content.decode'],
  ] as const)('正文异常 %i %s 保留请求关联，避免误报权限或重取票', async (statusCode, data, field) => {
    const notify = vi.fn()
    const request = vi.fn(async (method: string) => method === 'post'
      ? reply({ token: 'test' })
      : {
          ...reply(null),
          statusCode,
          data,
        })
    const runtime = createRuntime(source, {
      notify,
      transport: { request },
    })
    await expect(runtime.execute('getContent', { chapterId: `${base}/read/1` })).rejects.toMatchObject({
      code: statusCode === 200
        ? 'parse'
        : 'http',
      context: {
        field,
        requestId: 2,
        ...(statusCode !== 200 && { statusCode }),
      },
    })
    expect(request).toHaveBeenCalledTimes(2)
    expect(notify).not.toHaveBeenCalled()
  })

  const rejectedTicket = {
    ...reply(null),
    statusCode: 403,
    data: '{"code":"READER_TICKET_REQUIRED"}',
  }

  it('刷新期间的预读等待新票，旧票的迟到拒绝复用新票，明确的权限限制停止读取', async () => {
    let issued = 0
    const notify = vi.fn()
    const used: string[] = []
    const refreshing = Promise.withResolvers<void>()
    const refreshed = Promise.withResolvers<void>()
    const late = Promise.withResolvers<void>()
    const runtime = createRuntime(source, {
      notify,
      transport: {
        async request(method, url, opts) {
          if (method === 'post') {
            if (++issued === 2) {
              refreshing.resolve()
              await refreshed.promise
            }
            return reply({ token: `test-${issued}` })
          }
          const token = opts?.headers?.['x-reader-token'] ?? ''
          used.push(token)
          if (token === 'test-1') {
            if (url.includes('/chapters/2?'))
              await late.promise
            return rejectedTicket
          }
          return reply({ can_read: !url.includes('/chapters/4?'), content: '正文' })
        },
      },
    })
    const read = (id: number) => runtime.execute('getContent', { chapterId: `${base}/read/${id}` })
    const first = read(1)
    const delayed = read(2)
    await refreshing.promise
    const preload = read(3)
    await new Promise(resolve => setImmediate(resolve))
    refreshed.resolve()
    const chapters = await Promise.all([first, preload])
    late.resolve()
    chapters.push(await delayed)
    for (const chapter of chapters)
      expect(chapter).toMatch(/^正文\r\n<img /)
    expect(used).toEqual([
      'test-1',
      'test-1',
      'test-2',
      'test-2',
      'test-2',
    ])
    await expect(read(4)).rejects.toMatchObject({
      context: { field: 'content.access' },
    })
    expect(notify).toHaveBeenCalledOnce()
    expect(issued).toBe(2)
  })

  it.each(['申请失败', '再次拒票'])('补取%s后清除失效票，单章最多重读一次', async (cause) => {
    let issued = 0
    const used: string[] = []
    const runtime = createRuntime(source, {
      transport: {
        async request(method, _url, opts) {
          if (method === 'post') {
            if (++issued === 2 && cause === '申请失败')
              throw new Error('offline')
            return reply({
              token: String(issued),
            })
          }
          const token = opts?.headers?.['x-reader-token'] ?? ''
          used.push(token)
          return token === '3'
            ? reply({ can_read: true, content: '正文' })
            : rejectedTicket
        },
      },
    })
    const read = (id: number) => runtime.execute('getContent', { chapterId: `${base}/read/${id}` })
    await expect(read(1)).rejects.toMatchObject({
      code: cause === '申请失败'
        ? 'transport'
        : 'http',
    })
    expect(issued).toBe(2)
    expect(await read(2)).toContain('正文')
    expect(used).toEqual(cause === '申请失败'
      ? ['1', '3']
      : ['1', '2', '3'])
  })
})
