import type { Book, SourceContext } from '#src/types/index'
import type { WebViewSession } from '#src/types/runtime'
import { createBook, defineSource, findGroup, resolvePagination, resolveUrl, SourceError } from '#src/source-kit/index'

const baseUrl = 'https://www.alicesw.com'
const api = `${baseUrl}/api/v1`
const siteSession = { page: '/robots.txt', tokenKey: 'access_token' }
const readingSession = { ...siteSession, retryUnauthorizedAsGuest: true }
const pageSize = 12
const navigationTtl = 30 * 60 * 1000
const rankingShortcuts = [
  ['热度周榜', 'hot', 'week'],
  ['新书周榜', 'new_hot', 'week'],
  ['飙升周榜', 'rising', 'week'],
  ['收藏总榜', 'favorites', 'total'],
  ['字数榜', 'words', ''],
  ['热度日榜', 'hot', 'day'],
  ['热度月榜', 'hot', 'month'],
] as const

function endpoint(path: string) {
  return `${api}${path}${path.includes('?') ? '&' : '?'}zh=hans`
}

async function data<T>(ctx: SourceContext, url: string, session?: WebViewSession): Promise<T> {
  const { data: body } = session ? await ctx.http.getWithSession(url, session) : await ctx.http.get(url)
  const result = JSON.parse(body)
  ctx.require(result?.data != null && (result.code === undefined || result.code === 0 || result.code === 200), 'api.data')
  return result.data
}

function validId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

interface ApiBook {
  id: number
  book_no: number
  title: string
  author_name?: string
  author?: { pen_name: string }
  original_author?: string
  is_imported?: boolean
  category?: { name: string }
  synopsis?: string
  tags?: { name?: string, is_active?: boolean }[]
  last_chapter_at?: string
  chapter_count?: number
  cover_url?: string
  word_count?: number
}

function escapeText(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function detailIntro(row: ApiBook) {
  const names = new Set<string>()
  for (const tag of row.tags ?? []) {
    const name = tag.name?.trim()
    if (name && tag.is_active !== false && name !== row.category?.name?.trim())
      names.add(name)
  }
  const date = row.last_chapter_at?.match(/^\d{4}-\d{2}-\d{2}(?=T|\s|$)/)?.[0]
  const update = [
    date && `更新于 ${date}`,
    row.chapter_count != null && Number.isSafeInteger(row.chapter_count) && row.chapter_count >= 0 && `共 ${row.chapter_count} 章`,
  ].filter(Boolean).join(' · ')
  if (!names.size)
    return [row.synopsis, update].filter(Boolean).join('\n\n')

  const links = Array.from(names, name => `<a href="${baseUrl}/search?tag=${encodeURIComponent(name)}">${escapeText(name)}</a>`)
  const synopsis = escapeText(row.synopsis ?? '').replace(/\r\n?|\n/g, '<br>')
  return `@html: ${[synopsis, `题材：${links.join(' · ')}`, update].filter(Boolean).map(line => `<p>${line}</p>`).join('')}`
}

function rememberBook(ctx: SourceContext, number: number | string, id: number) {
  const { memory } = ctx.cache
  memory.set(String(number), String(id))
  if (memory.size > 256)
    memory.delete(memory.keys().next().value!)
}

function toBook(ctx: SourceContext, row: ApiBook, bookUrl = `${baseUrl}/books/${row.book_no}`): Book {
  ctx.require(validId(row.id) && validId(row.book_no) && typeof row.title === 'string' && row.title.trim(), 'book.identity')
  rememberBook(ctx, row.book_no, row.id)
  return createBook({
    bookUrl,
    name: row.title,
    author: (row.is_imported && row.original_author) || row.author_name || row.author?.pen_name || row.original_author || '',
    intro: row.synopsis ?? '',
    kind: row.category?.name ?? '',
    coverUrl: resolveUrl(baseUrl, row.cover_url ?? ''),
    wordCount: String(row.word_count ?? ''),
    tocUrl: endpoint(`/books/${row.id}/chapters`),
  })
}

async function canonicalPath(ctx: SourceContext, input: string, legacy: RegExp) {
  let url = new URL(input, baseUrl)
  ctx.require(url.origin === baseUrl, 'source.url')
  if (legacy.test(url.pathname)) {
    const document = await ctx.fetchPage(url.href)
    const canonical = document.find('link[rel="canonical"]').attr('href')
    ctx.require(canonical, 'source.canonical')
    url = new URL(canonical, baseUrl)
    ctx.require(url.origin === baseUrl, 'source.canonical')
  }
  return url.pathname
}

async function bookId(ctx: SourceContext, input: string) {
  const path = await canonicalPath(ctx, input, /^\/(?:novel\/\d+|other\/chapters\/id\/\d+)\.html$/)
  const internal = path.match(/^\/api\/v1\/books\/(\d+)(?:\/chapters)?$/)
  if (internal)
    return internal[1]
  const number = path.match(/^\/books\/(\d+)$/)?.[1] ?? ''
  ctx.require(number, 'book.url')
  const cached = ctx.cache.memory.get(number)
  if (cached)
    return cached
  const result = await data<{ id: number, book_no: number }>(ctx, endpoint(`/books/by-no/${number}`))
  ctx.require(validId(result.id) && String(result.book_no) === number, 'book.id')
  rememberBook(ctx, number, result.id)
  return String(result.id)
}

function optionalCacheError(error: unknown) {
  return error instanceof SourceError && error.context.field === 'cache' && (error.code === 'unsupported' || error.code === 'transport')
}

interface NavigationItem { id: number, name?: string, title?: string, slug?: string, source?: string, is_active: boolean, sort_order: number, periods?: string[] }
type Navigation = 'categories' | 'rankings'
function isNavigation(items: unknown, kind: Navigation): items is NavigationItem[] {
  return Array.isArray(items) && items.every(item => item && validId(item.id) && typeof item.is_active === 'boolean' && Number.isFinite(item.sort_order)
    && (kind === 'categories' ? typeof item.name === 'string' : typeof item.title === 'string' && Array.isArray(item.periods) && item.periods.every((period: unknown) => typeof period === 'string')))
}

async function navigation(ctx: SourceContext, kind: Navigation): Promise<NavigationItem[]> {
  const key = `alicesw:v1:hans:${kind}`
  try {
    const stored = await ctx.cache.get(key)
    if (stored) {
      const entry = JSON.parse(stored)
      if (Number.isFinite(entry?.expires) && entry.expires > Date.now() && isNavigation(entry.items, kind))
        return entry.items
    }
  }
  catch (error) {
    if (!(error instanceof SyntaxError) && !optionalCacheError(error))
      throw error
  }
  const items = await data<NavigationItem[]>(ctx, endpoint(kind === 'categories' ? '/categories' : '/operations/blocks?placement=ranking'))
  ctx.require(isNavigation(items, kind), 'find.navigation')
  const active = items.filter(item => item.is_active).sort((a, b) => a.sort_order - b.sort_order)
  try {
    await ctx.cache.set(key, JSON.stringify({ expires: Date.now() + navigationTtl, items: active }))
  }
  catch (error) {
    if (!optionalCacheError(error))
      throw error
  }
  return active
}

function skipUnavailableGroup(error: unknown): NavigationItem[] {
  if (error instanceof SyntaxError || (error instanceof SourceError && ['http', 'transport', 'response', 'parse', 'encoding'].includes(error.code)))
    return []
  throw error
}

interface ApiChapter { chapter_no: number, display_title?: string, title: string, is_free: boolean, is_unlocked: boolean }
function listUrl(path: string) {
  return endpoint(`${path}${path.includes('?') ? '&' : '?'}page={{page}}&page_size=${pageSize}`)
}

function rankingEntries(ranks: NavigationItem[], categories: NavigationItem[]) {
  const entries: [string, string][] = []
  for (const [title, source, period] of rankingShortcuts) {
    const rank = ranks.find(item => item.source === source)
    if (rank && (!period || rank.periods?.includes(period))) {
      const path = `/operations/blocks/${rank.id}/books`
      entries.push([title, listUrl(period ? `${path}?period=${period}` : path)])
    }
  }
  const hot = ranks.find(item => item.source === 'hot' && item.periods?.includes('week'))
  if (hot) {
    for (const category of categories)
      entries.push([`${category.name}周榜`, listUrl(`/operations/blocks/${hot.id}/books?period=week&category_id=${category.id}`)])
  }
  return entries
}

async function findTarget(ctx: SourceContext, url: string, page: number) {
  let target = new URL(resolvePagination(url, page), baseUrl)
  ctx.require(target.origin === baseUrl, 'find.url')
  const rank = target.pathname.match(/^\/other\/rank_hits\/order\/hits(?:_(day|week|month))?\.html$/)
  const category = target.pathname.match(/^\/lists\/(\d+)\.html$/)
  if (rank) {
    const period = rank[1]
    if (period) {
      const hot = (await navigation(ctx, 'rankings')).find(item => item.source === 'hot' && item.periods?.includes(period))
      if (!hot)
        return null
      target = new URL(listUrl(`/operations/blocks/${hot.id}/books?period=${period}`))
    }
    else {
      target = new URL(listUrl('/books?sort_by=view_count&sort_order=desc'))
    }
  }
  else if (category) {
    const item = (await navigation(ctx, 'categories')).find(item => item.slug === `legacy-${category[1]}`)
    if (!item)
      return null
    target = new URL(listUrl(`/books?category_id=${item.id}`))
  }
  else {
    ctx.require(/^\/api\/v1\/(?:books|operations\/blocks\/\d+\/books)$/.test(target.pathname), 'find.url')
  }
  target.searchParams.set('page', String(page))
  return target.href
}

export default defineSource({
  id: 'alicesw',
  name: '爱丽丝书屋',
  url: baseUrl,
  cookieJar: false,
  enabledLogin: true,
  testSeeds: {
    search: { key: '明月', page: 1 },
    info: `${baseUrl}/books/766346`,
    chapter: endpoint('/books/47802/chapters'),
    content: `${baseUrl}/read/71323298`,
    find: listUrl('/operations/blocks/18/books?period=day'),
  },
  operations: {
    async search(ctx, key, page) {
      const url = listUrl(`/search/books?q=${encodeURIComponent(key)}&sort=relevance`)
      const result = await data<{ items: ApiBook[] }>(ctx, resolvePagination(url, page))
      ctx.require(Array.isArray(result.items), 'search.list')
      return result.items.map(row => toBook(ctx, row))
    },
    async info(ctx, url) {
      const id = await bookId(ctx, url)
      const row = await data<ApiBook>(ctx, endpoint(`/books/${id}`))
      ctx.require(String(row.id) === id, 'book.id')
      return { ...toBook(ctx, row, url), intro: detailIntro(row) }
    },
    async chapter(ctx, url) {
      const id = await bookId(ctx, url)
      const rows = await data<ApiChapter[]>(ctx, endpoint(`/books/${id}/chapters`), readingSession)
      ctx.require(Array.isArray(rows) && rows.length, 'chapter.list')
      return rows.map((row, index) => {
        const name = row.display_title || row.title
        ctx.require(validId(row.chapter_no) && typeof name === 'string' && name.trim() && typeof row.is_free === 'boolean', 'chapter.item')
        return { name, chapterId: `${baseUrl}/read/${row.chapter_no}`, index, isVip: !row.is_free, isPay: !row.is_free && row.is_unlocked === true, isVolume: false, tag: '' }
      })
    },
    async content(ctx, url) {
      const path = await canonicalPath(ctx, url, /^\/book\/\d+\/[\w-]+\.html$/)
      const number = path.match(/^\/read\/(\d+)$/)?.[1]
      ctx.require(number, 'chapter.url')
      const result = await data<{ can_read: boolean, content: string }>(ctx, endpoint(`/chapters/${number}`), readingSession)
      ctx.require(result.can_read === true, 'content.access')
      ctx.require(typeof result.content === 'string' && result.content.trim(), 'content.text')
      return result.content.replace(/\r\n?|\n/g, '\r\n\r\n')
    },
    async getfinds(ctx) {
      const [ranks, kinds] = await Promise.all([
        navigation(ctx, 'rankings').catch(skipUnavailableGroup),
        navigation(ctx, 'categories').catch(skipUnavailableGroup),
      ])
      const rankings = rankingEntries(ranks, kinds)
      const latest = '/books?sort_by=last_chapter_at&sort_order=desc'
      return [
        ...(rankings.length ? findGroup('排行榜', rankings) : []),
        ...findGroup('分类', [
          ['全部', listUrl(latest)],
          ...kinds.map(item => [item.name!, listUrl(`${latest}&category_id=${item.id}`)] as const),
        ]),
      ]
    },
    async find(ctx, url, page) {
      const target = await findTarget(ctx, url, page)
      if (!target)
        return []
      const result = await data<{ books: ApiBook[] }>(ctx, target)
      ctx.require(Array.isArray(result.books), 'find.list')
      return result.books.map(row => toBook(ctx, row))
    },
    async getloginurl() { return `${baseUrl}/login?redirect=%2F` },
    async login(ctx) {
      try {
        const user = await data<Record<string, unknown>>(ctx, endpoint('/users/me'), siteSession)
        return validId(user.id) || validId(user.user_no)
      }
      catch (error) {
        if (error instanceof SourceError && error.code === 'http' && error.context.statusCode === 401)
          return false
        throw error
      }
    },
  },
})
