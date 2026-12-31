// @vitest-environment node

import type { HttpTransport } from '@oevery/qysg-source-kit/testing'
import type { Channel } from '../../src/pixiv/books.ts'
import type { Board } from '../../src/pixiv/discovery.ts'
import { fileURLToPath } from 'node:url'
import { contentImage, SourceError } from '@oevery/qysg-source-kit'
import { createRuntime, loadScenario, replaySource, runSource } from '@oevery/qysg-source-kit/testing'
import { expect, it, vi } from 'vitest'
import source from '../../src/pixiv'
import { loadFeed } from '../../src/pixiv/discovery.ts'

const base = 'https://www.pixiv.net'
const cover = 'https://i.pximg.net/cover.jpg'

function transport(responses: Record<string, unknown>): HttpTransport {
  return {
    async request(method, url) {
      const { pathname: path, searchParams } = new URL(url)
      if (!Object.hasOwn(responses, path))
        throw new Error(path)
      const response = responses[path]
      const body = typeof response === 'function'
        ? await response(searchParams)
        : response
      return {
        method,
        statusCode: 200,
        statusMessage: '',
        headers: {},
        body: '',
        data: JSON.stringify(path === '/ranking.php'
          ? body
          : { error: false, body }),
      }
    },
  }
}

it('漫画目录按系列序号排列，缩略图缺失时保留第二话并排除无关作品', async () => {
  const scenario = loadScenario(fileURLToPath(new URL('../fixtures/pixiv/series.scenario.json', import.meta.url)))
  const result = await replaySource(source, scenario)
  expect(result.data).toMatchObject([
    { index: 0, chapterId: `${base}/artworks/125544091` },
    { index: 1, chapterId: `${base}/artworks/148433586`, name: '第 2 话' },
    { index: 2, chapterId: `${base}/artworks/153915144` },
  ])
})

it('分类搜索及混合搜索复用同一作品标识，合并同页小说系列', async () => {
  const work = { title: '单篇', userName: '作者', url: cover }
  const series = { ...work, seriesId: '48', seriesTitle: '系列' }
  const http = transport({
    '/ajax/search/novels/cat': {
      novel: {
        data: [
          { ...series, id: '1' },
          { ...series, id: '2' },
          { ...work, id: '3' },
        ],
      },
    },
    '/ajax/search/manga/cat': {
      manga: {
        data: [
          { ...work, id: '3' },
        ],
      },
    },
  })
  const input = { keyword: 'cat', page: 1, env: 'searchone' }
  const novels = [
    { bookUrl: `${base}/novel/series/48`, type: '0', name: '系列' },
    { bookUrl: `${base}/novel/show.php?id=3`, type: '0' },
  ]
  const comics = [
    {
      bookUrl: `${base}/artworks/3`,
      type: '2',
      coverUrl: {
        url: cover,
        headers: { Referer: `${base}/` },
      },
    },
  ]
  const all = await runSource(source, 'search', input, { transport: http })
  expect(all.data).toMatchObject([
    ...novels,
    ...comics,
  ])
  for (const [searchType, expected] of [
    ['novel', novels],
    ['comic', comics],
    ['audio', []],
  ] as const) {
    const result = await runSource(source, 'search', input, { transport: http, searchType })
    expect(result.data).toMatchObject(expected)
    expect(result.requests).toHaveLength(searchType === 'audio'
      ? 0
      : 1)
  }
})

it('混合搜索保留另一侧可用结果，双侧失败和运行时终止仍报告错误', async () => {
  const input = { keyword: 'cat', page: 1, env: 'searchone' }
  const data = [
    { id: '3', title: '猫' },
  ]
  const mixed = (novels: unknown, comics: unknown) => runSource(source, 'search', input, {
    transport: transport({ '/ajax/search/novels/cat': novels, '/ajax/search/manga/cat': comics }),
  })
  const novels = {
    novel: { data },
  }
  const comics = {
    manga: { data },
  }
  expect((await mixed(novels, null)).data).toMatchObject([
    { bookUrl: `${base}/novel/show.php?id=3` },
  ])
  expect((await mixed(null, comics)).data).toMatchObject([
    { bookUrl: `${base}/artworks/3` },
  ])
  expect((await mixed(null, null)).diagnostic?.code).toBe('response')
  for (const code of ['timeout', 'cancelled', 'budget'] as const) {
    const result = await mixed(novels, () => {
      throw new SourceError(code, { sourceId: 'pixiv', operation: 'search' })
    })
    expect(result.diagnostic?.code).toBe(code)
  }
})

const seriesInput = { tocUrl: `${base}/user/4/series/98` }
const total = 1027
function seriesPage(page: number) {
  const end = total - (page - 1) * 12
  const series = Array.from({
    length: Math.min(12, end),
  }, (_, i) => ({
    workId: String(end - i),
    order: end - i,
  }))
  return {
    page: { seriesId: 98, total, series },
    thumbnails: { illust: [] },
  }
}

it('长目录按话序完整合并，限制并发请求', async () => {
  const result = await runSource(source, 'getChapters', seriesInput, {
    transport: transport({
      '/ajax/series/98': (params: URLSearchParams) => seriesPage(Number(params.get('p'))),
    }),
    profile: true,
  })
  expect(result.data?.map(row => row.chapterId)).toEqual(Array.from({ length: total }, (_, i) => `${base}/artworks/${i + 1}`))
  expect(result.profile?.http.peak).toBeGreaterThan(1)
  expect(result.profile?.http.peak).toBeLessThanOrEqual(3)
})

it('目录超出页数预算时只请求首页，重复页会中止后续批次', async () => {
  const http = transport({
    '/ajax/series/98': seriesPage(1),
  })
  const over = await runSource(source, 'getChapters', seriesInput, { transport: http, maxPages: 1 })
  expect(over.diagnostic?.code).toBe('budget')
  expect(over.requests).toHaveLength(1)
  const repeated = await runSource(source, 'getChapters', seriesInput, { transport: http })
  expect(repeated.diagnostic?.code).toBe('pagination')
  expect(repeated.requests.length).toBeLessThanOrEqual(4)
})

function feed(http: HttpTransport, channel: Channel, board: Board) {
  return runSource({
    ...source,
    operations: {
      async browse(ctx) {
        const page = await loadFeed(ctx, channel, board, 1)
        return [...page.items]
      },
    },
  }, 'browse', { url: base, page: 1 }, { transport: http })
}

it('小说发现仅在成功返回空数组时取首页推荐，保留全年龄限制、推荐顺序和中文优先', async () => {
  const work = {
    title: '猫',
    userName: '作者',
    userId: '8',
    language: 'ja',
    xRestrict: 0,
  }
  const discover = (body: unknown) => feed(transport({
    '/ajax/novel/discovery': body,
    '/ajax/top/novel': {
      page: {
        recommend: {
          ids: ['3', '2', '1', '4', '5', '6', '7'],
        },
      },
      thumbnails: {
        novel: [
          {
            ...work,
            id: '1',
            language: 'zh-cn',
            seriesId: '12',
            seriesTitle: '系列',
          },
          { ...work, id: '2' },
          { ...work, id: '3' },
          { ...work, id: '4', xRestrict: 1 },
          { ...work, id: '5', xRestrict: undefined },
          { ...work, id: '6', isMasked: true },
          { ...work, id: '8' },
        ],
      },
    },
  }), 'novel', 'discover')
  const empty = await discover({ novels: [] })
  expect(empty.data).toMatchObject([
    { bookUrl: `${base}/novel/series/12`, userId: '8' },
    { bookUrl: `${base}/novel/show.php?id=3` },
    { bookUrl: `${base}/novel/show.php?id=2` },
  ])
  const normal = await discover({
    novels: [
      { ...work, id: '9' },
    ],
  })
  expect(normal.data).toMatchObject([
    { bookUrl: `${base}/novel/show.php?id=9` },
  ])
  expect(normal.requests).toHaveLength(1)
  const invalid = await discover({})
  expect(invalid.diagnostic?.code).toBe('parse')
  expect(invalid.requests).toHaveLength(1)
})

it('漫画周榜和插画发现分流，跳过遮蔽项并保留原始排名和系列地址', async () => {
  const row = {
    title: '猫',
    user_name: '作者',
    user_id: '3',
    illust_type: '1',
    url: cover,
  }
  const series = { illust_series_id: '42', illust_series_title: '猫系列', illust_series_content_count: '12' }
  const http = transport({
    '/ranking.php': (params: URLSearchParams) => {
      if (params.get('mode') !== 'weekly' || params.get('content') !== 'manga')
        return { contents: [] }
      return {
        contents: [
          {
            ...row,
            rank: 1,
            illust_id: 1,
            is_masked: true,
          },
          {
            ...row,
            rank: 2,
            illust_id: 2,
            illust_type: '0',
          },
          {
            ...row,
            rank: 3,
            illust_id: 3,
            illust_series: series,
          },
        ],
      }
    },
    '/ajax/illust/discovery': {
      illusts: [0, 1, 2, 0, 0, 0].map((illustType, index) => ({
        id: String(10 + index),
        title: '猫',
        userName: '画师',
        illustType,
        url: cover,
      })),
    },
  })
  const manga = await feed(http, 'manga', 'weekly')
  expect(manga.data).toMatchObject([
    {
      rank: 3,
      bookUrl: `${base}/user/3/series/42`,
      name: '猫系列',
      badge: '12 话',
    },
  ])
  const art = await feed(http, 'illust', 'discover')
  expect(art.data?.map(book => book.bookUrl)).toEqual([10, 13, 14, 15].map(id => `${base}/artworks/${id}`))
})

const comicPages = [
  {
    urls: { regular: cover },
  },
]
const originalImage = contentImage({
  url: cover,
  headers: { Referer: `${base}/` },
})
const chapterId = `${base}/artworks/2`

it('阅读已打开的禁评漫画复用详情，只返回原图', async () => {
  const detail = vi.fn(() => ({
    id: '2',
    userId: '4',
    title: '漫画',
    illustType: 1,
    commentOff: 1,
  }))
  const runtime = createRuntime(source, {
    transport: transport({
      '/ajax/illust/2': detail,
      '/ajax/illust/2/pages': comicPages,
    }),
  })
  const book = await runtime.execute('getBook', { bookUrl: chapterId })
  expect(typeof book.intro === 'object' && book.intro.html.match(/@onclick:/g)).toHaveLength(1)
  expect(await runtime.execute('getContent', { chapterId })).toBe(originalImage)
  expect(detail).toHaveBeenCalledTimes(1)
})

it('漫画补查挂起仍交付原图，屏宽无响应仍交付小说和章评', async () => {
  vi.useFakeTimers()
  try {
    const pending = () => new Promise<never>(() => {})
    const runtime = createRuntime(source, {
      transport: transport({
        '/ajax/illust/2': pending,
        '/ajax/illust/2/pages': comicPages,
        '/ajax/novel/7': {
          id: '7',
          userId: '4',
          content: '正文',
          commentOff: 0,
        },
      }),
      screenWidth: pending,
    })
    const comic = runtime.execute('getContent', { chapterId })
    const novel = runtime.execute('getContent', { chapterId: `${base}/novel/show.php?id=7` })
    await vi.runAllTimersAsync()
    expect(await comic).toBe(originalImage)
    expect(await novel).toMatch(/^正文[\s\S]+"js":/)
  }
  finally {
    vi.useRealTimers()
  }
})

it('小说系列保留作者入口，禁评章节只输出正文', async () => {
  const runtime = createRuntime(source, {
    transport: transport({
      '/ajax/novel/series/9': {
        id: '9',
        title: '系列',
        userId: '4',
        userName: '作者',
        commentOff: 0,
      },
      '/ajax/novel/7': {
        id: '7',
        userId: '4',
        content: '正文',
        commentOff: 1,
        commentCount: 5,
      },
    }),
  })
  const book = await runtime.execute('getBook', { bookUrl: `${base}/novel/series/9` })
  expect(typeof book.intro === 'object' && book.intro.html.match(/@onclick:/g)).toHaveLength(1)
  expect(await runtime.execute('getContent', { chapterId: `${base}/novel/show.php?id=7` })).toBe('正文')
})

it('漫画补查仅降级站点错误，保留运行时终止语义', async () => {
  const read = (detail: unknown) => runSource(source, 'getContent', { chapterId }, {
    transport: transport({ '/ajax/illust/2': detail, '/ajax/illust/2/pages': comicPages }),
  })
  expect((await read('异常响应')).data).toBe(originalImage)
  for (const code of ['cancelled', 'budget', 'timeout'] as const) {
    const result = await read(() => {
      throw new SourceError(code, { sourceId: 'pixiv', operation: 'getContent' })
    })
    expect(result.diagnostic?.code).toBe(code)
  }
})

it('分页图片保留接口顺序、扩展名和 Referer，小说插图独立成段', async () => {
  const pages = ['a.png', 'b.jpg'].map(name => ({
    urls: { regular: `https://i.pximg.net/${name}` },
  }))
  const http = transport({
    '/ajax/illust/7': null,
    '/ajax/illust/7/pages': pages,
    '/ajax/novel/8': {
      id: '8',
      content: '图前[pixivimage:7-2]图后[uploadedimage:4]完',
      textEmbeddedImages: { 4: pages[0] },
    },
  })
  const [a, b] = pages.map(item => `<img src="${item.urls.regular},{"headers":{"Referer":"https://www.pixiv.net/"}}" />`)
  const comic = await runSource(source, 'getContent', { chapterId: `${base}/artworks/7` }, { transport: http })
  expect(comic.data).toBe(a + b)
  const novel = await runSource(source, 'getContent', { chapterId: `${base}/novel/show.php?id=8` }, { transport: http })
  expect(novel.data).toBe(`图前\r\n${b}\r\n图后\r\n${a}\r\n完`)
})
