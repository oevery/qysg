// @vitest-environment node
import { readFileSync } from 'node:fs'
import { SourceError } from '@oevery/qysg-source-kit'
import { createRuntime, replayTransport, runSource } from '@oevery/qysg-source-kit/testing'
import { describe, expect, it, vi } from 'vitest'
import source from '../../src/alicesw'
import { assertRecordedResult, recordedCases } from './recorded'
import { exchange } from './scenarios'

const base = source.url
const api = `${base}/api/v1`
const examples = JSON.parse(fixture('list-examples.json')).data
function fixture(name: string) {
  return readFileSync(new URL(`../fixtures/alicesw/${name}`, import.meta.url), 'utf8')
}
function reply(value: unknown) {
  return { method: 'get', statusCode: 200, headers: {}, data: JSON.stringify({ data: value }), body: '', statusMessage: '' }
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
    if (scenario.operation === 'content')
      expect((result.data as string).split('\r\n\r\n')).toEqual(JSON.parse(scenario.exchanges[0].response.data).data.content.split('\n'))
  })

  it('列表书号可直接读取详情和目录，损坏或过期的发现缓存会刷新', async () => {
    const store = new Map<string, string>()
    const cache = { get: async (key: string) => store.get(key) ?? null, set: async (key: string, value: string) => store.set(key, value) }
    const row = JSON.parse(fixture('info-live-response-2.json')).data
    const pages = new Map<string, unknown>([
      ['/api/v1/categories', examples.categories],
      ['/api/v1/operations/blocks', examples['rank-blocks']],
      ['/api/v1/books', { books: [row] }],
      ['/api/v1/books/47802', row],
      ['/api/v1/books/47802/chapters', JSON.parse(fixture('chapter-live-response-1.json')).data],
    ])
    const request = vi.fn(async (_method: string, address: string) => reply(pages.get(new URL(address).pathname)))
    const runtime = () => createRuntime(source, { cache, transport: { request } })
    const first = runtime()
    const finds = await first.execute('getDiscoveryEntries')
    const category = finds.find(item => item.title === '科幻')!
    const [book] = await first.execute('browse', { url: category.url!, page: 2 })
    expect(await first.execute('getBook', { bookUrl: book.bookUrl })).toMatchObject({ name: row.title, tocUrl: book.tocUrl })
    expect(await first.execute('getChapters', { tocUrl: book.tocUrl })).toHaveLength(99)
    for (const [key, value] of store) {
      const entry = JSON.parse(value)
      store.set(key, key.endsWith('categories') ? 'invalid json' : JSON.stringify({ ...entry, expires: Date.now() - 1 }))
    }
    request.mockClear()
    expect(await runtime().execute('getDiscoveryEntries')).toEqual(finds)
    expect(request.mock.calls.map(([, address]) => new URL(address).pathname).sort()).toEqual(['/api/v1/categories', '/api/v1/operations/blocks'])
  })

  it('两层发现按顺序展示全站榜和全部分类周榜，各入口保留筛选条件翻页', async () => {
    const responses = new Map(Object.entries({
      '/api/v1/categories': examples.categories,
      '/api/v1/operations/blocks?placement=ranking': examples['rank-blocks'],
      '/api/v1/books?category_id=25&sort_by=last_chapter_at&sort_order=desc&page=2&page_size=12': examples.category2,
      '/api/v1/books?category_id=25&sort_by=last_chapter_at&sort_order=desc&page=36&page_size=12': examples['category-past-end'],
      '/api/v1/books?sort_by=last_chapter_at&sort_order=desc&page=1&page_size=12': examples.latest,
      '/api/v1/operations/blocks/18/books?period=day&page=2&page_size=12': examples.rank2,
      '/api/v1/operations/blocks/18/books?period=week&category_id=25&page=2&page_size=12': { books: [] },
      '/api/v1/search/books?q=%E6%98%8E%E6%9C%88&sort=relevance&page=2&page_size=12': examples.search2,
      '/api/v1/search/books?q=missing&sort=relevance&page=1&page_size=12': examples['empty-search'],
    }).map(([path, body]) => {
      const url = new URL(path, base)
      url.searchParams.set('zh', 'hans')
      return [normalizedUrl(url.href), body] as const
    }))
    const request = vi.fn(async (_method: string, address: string) => {
      const response = responses.get(normalizedUrl(address))
      if (!response)
        throw new Error('缺少匹配的请求样本')
      return reply(response)
    })
    const runtime = createRuntime(source, { transport: { request } })
    const finds = await runtime.execute('getDiscoveryEntries')
    expect(request).toHaveBeenCalledTimes(2)
    expect(finds.filter(item => item.kind === 'group').map(item => item.title)).toEqual(['排行榜', '分类'])
    const categoryNames = examples.categories.map((item: { name: string }) => item.name)
    const titles = finds.map(item => item.title)
    const globalRankings = ['热度周榜', '新书周榜', '飙升周榜', '收藏总榜', '字数榜', '热度日榜', '热度月榜']
    expect(titles.slice(1, titles.indexOf('分类'))).toEqual([...globalRankings, ...categoryNames.map((name: string) => `${name}周榜`)])
    expect(titles.slice(titles.indexOf('分类') + 1)).toEqual(['全部', ...categoryNames])
    const urlFor = (title: string) => finds.find(item => item.title === title)!.url!
    expect(await runtime.execute('browse', { url: urlFor('科幻周榜'), page: 2 })).toEqual([])
    expect(normalizedUrl(request.mock.lastCall![1])).toBe(normalizedUrl(`${api}/operations/blocks/18/books?period=week&category_id=25&page=2&page_size=12&zh=hans`))
    for (const [title, page, number] of [['科幻', 2, 647865], ['热度日榜', 2, 664801], ['全部', 1, 980071]] as const) {
      const [first] = await runtime.execute('browse', { url: urlFor(title), page })
      expect(first.bookUrl).toBe(`${base}/books/${number}`)
    }
    expect(await runtime.execute('browse', { url: urlFor('科幻'), page: 36 })).toEqual([])
    expect((await runtime.execute('search', { keyword: '明月', page: 2 }))[0].bookUrl).toBe(`${base}/books/209653`)
    expect(await runtime.execute('search', { keyword: 'missing', page: 1 })).toEqual([])
  })

  it.each(['分类', '排行榜'])('%s 接口失败时保留可用分组和固定书单', async (missing) => {
    const runtime = createRuntime(source, { transport: { async request(_method, address) {
      if (new URL(address).pathname.endsWith('/categories'))
        return missing === '分类' ? { ...reply(null), statusCode: 503 } : reply(examples.categories)
      return missing === '排行榜' ? { ...reply(null), data: '<html></html>' } : reply(examples['rank-blocks'])
    } } })
    const titles = (await runtime.execute('getDiscoveryEntries')).map(item => item.title)
    expect(titles).toEqual(expect.arrayContaining(['分类', '全部', missing === '分类' ? '热度周榜' : '校园']))
    expect(titles).not.toContain('校园周榜')
    expect(titles).not.toContain(missing === '分类' ? '校园' : '排行榜')
  })

  it('详情保留简介换行，题材链接去重并安全编码，同一响应提供更新信息', async () => {
    const row = {
      id: 10,
      book_no: 20,
      title: '测试',
      category: { name: '系统' },
      synopsis: '<正文>\n下一段',
      last_chapter_at: '2026-10-29T10:43:36+08:00',
      chapter_count: 26,
    }
    const tags = [{ name: '系统' }, { name: ' A&B ' }, { name: 'A&B' }, { name: '隐藏', is_active: false }]
    const request = vi.fn().mockResolvedValueOnce(reply({ ...row, tags })).mockResolvedValueOnce(reply(row))
    const runtime = createRuntime(source, { transport: { request } })
    const url = `${api}/books/10`
    const book = await runtime.execute('getBook', { bookUrl: url })
    expect(book.kind).toBe('系统')
    expect(book.intro).toEqual({ html: `<p>&lt;正文&gt;<br>下一段</p><p>题材：<a href="${base}/search?tag=A%26B">A&amp;B</a></p><p>更新于 2026-10-29 · 共 26 章</p>` })
    expect((await runtime.execute('getBook', { bookUrl: url })).intro).toBe('<正文>\n下一段\n\n更新于 2026-10-29 · 共 26 章')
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
      exchanges: [exchange('get', url, fixture('catalog-47596.json'))],
    })
    const runtime = createRuntime(source, { transport })
    const chapters = await runtime.execute('getChapters', { tocUrl: url })
    transport.finish()
    expect(chapters).toHaveLength(16)
    expect(chapters[0]).toMatchObject({ chapterId: `${base}/read/58166416`, isVip: false, index: 0 })
    expect(chapters[15]).toMatchObject({ chapterId: `${base}/read/50091681`, index: 15 })
  })

  it('旧发现地址按周期、分类和实际页码请求 API', async () => {
    const store = new Map<string, string>()
    const cache = { get: async (key: string) => store.get(key) ?? null, set: async (key: string, value: string) => store.set(key, value) }
    const request = vi.fn(async (_method: string, address: string) => {
      const { pathname } = new URL(address)
      if (pathname === '/api/v1/operations/blocks')
        return reply([{ id: 81, title: '热度榜', source: 'hot', periods: ['day', 'week', 'month'], is_active: true, sort_order: 0 }])
      if (pathname === '/api/v1/categories')
        return reply([{ id: 25, name: '科幻', slug: 'legacy-71', is_active: true, sort_order: 0 }])
      return reply(examples.rank2)
    })
    const runtime = createRuntime(source, { transport: { request }, cache })
    const cases = [
      ...['day', 'week', 'month'].map(period => [`/other/rank_hits/order/hits_${period}.html`, `/operations/blocks/81/books?period=${period}`]),
      ['/other/rank_hits/order/hits.html', '/books?sort_by=view_count&sort_order=desc'],
      ['/lists/71.html?page={{page}}', '/books?category_id=25'],
    ]
    for (const [old, current] of cases) {
      await runtime.execute('browse', { url: base + old, page: 2 })
      expect(normalizedUrl(request.mock.lastCall![1])).toBe(normalizedUrl(`${api}${current}&page=2&page_size=12&zh=hans`))
    }
    expect(await runtime.execute('browse', { url: `${base}/lists/67.html`, page: 1 })).toEqual([])
    await expect(runtime.execute('browse', { url: 'https://example.org/other/rank_hits/order/hits_day.html', page: 1 })).rejects.toMatchObject({ context: { field: 'find.url' } })
    expect(request).toHaveBeenCalledTimes(cases.length + 2)
  })

  it.each(['cancelled', 'budget', 'timeout'] as const)('缓存读取不能吞掉 %s', async (code) => {
    const error = new SourceError(code, { sourceId: source.id, operation: 'getDiscoveryEntries', field: 'cache' })
    const request = vi.fn()
    const runtime = createRuntime(source, { cache: { async get() {
      throw error
    }, set: vi.fn() }, transport: { request } })
    await expect(runtime.execute('getDiscoveryEntries')).rejects.toBe(error)
    expect(request).not.toHaveBeenCalled()
  })

  it.each(['chapter', 'content'] as const)('旧书架直接执行 %s 时沿 canonical 找到新版 API', async (op) => {
    const chapter = op === 'chapter'
    const legacy = base + (chapter ? '/other/chapters/id/49989.html' : '/book/51226/7c7c49563a3ec.html')
    const target = base + (chapter ? '/books/766346' : '/read/71323298')
    const entries = [exchange('get', legacy, `<link rel="canonical" href="${target}">`)]
    if (chapter)
      entries.push(exchange('get', `${api}/books/by-no/766346?zh=hans`, fixture('info-live-response-1.json')))
    entries.push(exchange('get', `${api + (chapter ? '/books/47802/chapters' : '/chapters/71323298')}?zh=hans`, fixture(`${op}-live-response-1.json`)))
    const result = await runSource(source, op, [legacy], { scenario: { version: 1, sourceId: source.id, operation: op, args: [legacy], provenance: 'synthetic', exchanges: entries } })
    expect(result.status).toBe('success')
    expect(chapter ? result.data : (result.data as string).split('\r\n\r\n')).toHaveLength(chapter ? 99 : 469)
  })

  it('不可读章节即便含提示也不能当正文返回', async () => {
    const result = await runSource(source, 'content', [`${base}/read/123`], { transport: { request: async () => reply({ can_read: false, content: '登录后阅读' }) } })
    expect(result.diagnostic).toMatchObject({ code: 'parse', field: 'content.access' })
  })
})
