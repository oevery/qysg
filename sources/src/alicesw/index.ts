import type { Book, HttpClient, SessionResponse, SourceContext } from '@oevery/qysg-source-kit'
import { action, bookIntro, chapterTag, createBook, createBookDetail, createChapter, defineSource, resolveUrl, SourceError } from '@oevery/qysg-source-kit'
import { discoveryEntries, findTarget, pageSize } from './discovery.ts'
import { readPage } from './reader.ts'
import { baseUrl, originFor, routeActions } from './routes.ts'

function apiDefaults(origin: string) {
  return {
    baseUrl: `${origin}/api/v1`,
    query: { zh: 'hans' },
  }
}
function siteSession(origin: string, retryUnauthorizedAsGuest = false) {
  return {
    origin,
    page: '/robots.txt',
    tokenKey: 'access_token',
    retryUnauthorizedAsGuest,
  }
}

function data<T>(ctx: SourceContext, response: SessionResponse, field = 'api.data'): T {
  const result = ctx.parseJson(response, field) as { data: T, code?: unknown }
  ctx.require(result?.data != null && (result.code === undefined || result.code === 0 || result.code === 200), field, 'parse', response)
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
  category?: { id?: number, name: string }
  synopsis?: string
  tags?: { name?: string, is_active?: boolean }[]
  last_chapter_at?: string
  chapter_count?: number
  comment_count?: number
  cover_url?: string
  word_count?: number
}

function detailIntro(origin: string, row: ApiBook, author: string) {
  const fields = []
  if (author)
    fields.push({ label: '作者', value: author, url: `${origin}/search?q=${encodeURIComponent(author)}&scope=author` })
  const category = row.category?.name?.trim()
  if (category) {
    const url = validId(row.category?.id)
      ? `${origin}/search?category=${row.category.id}`
      : undefined
    fields.push({ label: '分类', value: category, url })
  }
  const names = new Set<string>()
  for (const tag of row.tags ?? []) {
    const name = tag.name?.trim()
    if (name && tag.is_active !== false && name !== category)
      names.add(name)
  }
  return bookIntro({
    summary: row.synopsis,
    fields,
    tags: Array.from(names, name => ({ label: name, url: `${origin}/search?tag=${encodeURIComponent(name)}` })),
    updatedAt: row.last_chapter_at,
    chapterCount: row.chapter_count,
    actions: [
      {
        label: '书评',
        count: row.comment_count,
        action: action('book', JSON.stringify({ id: row.id, title: row.title })),
      },
    ],
  })
}

function rememberBook(ctx: SourceContext, origin: string, number: number | string, id: number) {
  const { memory } = ctx.cache
  memory.set(`${origin}/${number}`, String(id))
  if (memory.size > 256)
    memory.delete(memory.keys().next().value!)
}

function toBook(ctx: SourceContext, origin: string, row: ApiBook, bookUrl = `${baseUrl}/books/${row.book_no}`): Book {
  ctx.require(validId(row.id) && validId(row.book_no) && typeof row.title === 'string' && row.title.trim(), 'book.identity')
  rememberBook(ctx, origin, row.book_no, row.id)
  const cover = resolveUrl(origin, row.cover_url ?? '')
  return createBook({
    bookUrl,
    name: row.title,
    author: (row.is_imported && row.original_author) || row.author_name || row.author?.pen_name || row.original_author || '',
    intro: row.synopsis ?? '',
    kind: row.category?.name ?? '',
    coverUrl: cover.startsWith(`${baseUrl}/`)
      ? origin + cover.slice(baseUrl.length)
      : cover,
    wordCount: String(row.word_count ?? ''),
    tocUrl: `${baseUrl}/api/v1/books/${row.id}/chapters?zh=hans`,
  })
}

async function canonicalPath(ctx: SourceContext, origin: string, input: string, legacy: RegExp) {
  let url = new URL(input, baseUrl)
  ctx.require(url.origin === baseUrl, 'source.url')
  if (legacy.test(url.pathname)) {
    const document = await ctx.fetchPage(origin + url.pathname + url.search)
    const canonical = document.find('link[rel="canonical"]').attr('href')
    ctx.require(canonical, 'source.canonical')
    url = new URL(canonical, baseUrl)
    ctx.require(url.origin === baseUrl || url.origin === origin, 'source.canonical')
  }
  return url.pathname
}

async function bookId(ctx: SourceContext, origin: string, api: HttpClient, input: string) {
  const path = await canonicalPath(ctx, origin, input, /^\/(?:novel\/\d+|other\/chapters\/id\/\d+)\.html$/)
  const internal = path.match(/^\/api\/v1\/books\/(\d+)(?:\/chapters)?$/)
  if (internal)
    return internal[1]
  const number = path.match(/^\/books\/(\d+)$/)?.[1] ?? ''
  ctx.require(number, 'book.url')
  const cached = ctx.cache.memory.get(`${origin}/${number}`)
  if (cached)
    return cached
  const result = data<{ id: number, book_no: number }>(ctx, await api(`/books/by-no/${number}`))
  ctx.require(validId(result.id) && String(result.book_no) === number, 'book.id')
  rememberBook(ctx, origin, number, result.id)
  return String(result.id)
}

interface ApiChapter { word_count?: number, published_at?: string, chapter_no: number, display_title?: string, title: string, is_free: boolean, is_unlocked: boolean }

const pages = { settings: './pages/settings.tsx', comments: './pages/comments.tsx' } as const
export type AliceContext = SourceContext<keyof typeof pages>

function openComments(ctx: AliceContext, site: string, kind: 'chapter' | 'book', id: string, name?: string) {
  const label = kind === 'chapter'
    ? '章评'
    : '书评'
  return ctx.page.sheet('comments', {
    url: site,
    title: label,
    input: { kind, id, name },
  })
}

export default defineSource({
  id: 'alicesw',
  name: '爱丽丝书屋',
  url: baseUrl,
  cookieJar: false,
  enabledLogin: true,
  pages,
  actions: {
    ...routeActions,
    async book(ctx, input) {
      const { id, title } = JSON.parse(input)
      ctx.require(validId(id) && typeof title === 'string', 'comment.book')
      await openComments(ctx, await originFor(ctx), 'book', String(id), title)
    },
    async chapter(ctx, input) {
      const { number, title } = JSON.parse(input)
      ctx.require(typeof number === 'string' && /^\d+$/.test(number), 'comment.chapter')
      await openComments(ctx, await originFor(ctx), 'chapter', number, typeof title === 'string'
        ? title
        : undefined)
    },
  },
  operations: {
    async search(ctx, { keyword: key, page }) {
      const origin = await originFor(ctx)
      const api = ctx.http.create(apiDefaults(origin))
      const query = {
        q: key,
        sort: 'relevance',
        page,
        page_size: pageSize,
      }
      const result = data<{ items: ApiBook[] }>(ctx, await api('/search/books', { query }))
      ctx.require(Array.isArray(result.items), 'search.list')
      return result.items.map(row => toBook(ctx, origin, row))
    },
    async getBook(ctx, { bookUrl: url }) {
      const origin = await originFor(ctx)
      const api = ctx.http.create(apiDefaults(origin))
      const id = await bookId(ctx, origin, api, url)
      const row = data<ApiBook>(ctx, await api(`/books/${id}`))
      ctx.require(String(row.id) === id, 'book.id')
      const book = toBook(ctx, origin, row, url)
      return createBookDetail(ctx, {
        ...book,
        intro: detailIntro(origin, row, book.author),
      })
    },
    async getChapters(ctx, { tocUrl: url }) {
      const origin = await originFor(ctx)
      const api = ctx.http.create(apiDefaults(origin))
      const id = await bookId(ctx, origin, api, url)
      const rows = data<ApiChapter[]>(ctx, await api(`/books/${id}/chapters`, {
        session: siteSession(origin, true),
      }))
      ctx.require(Array.isArray(rows) && rows.length, 'chapter.list')
      return rows.map((row, index) => {
        const name = row.display_title || row.title
        ctx.require(validId(row.chapter_no) && typeof name === 'string' && name.trim() && typeof row.is_free === 'boolean', 'chapter.item')
        return createChapter({
          name,
          chapterId: `${baseUrl}/read/${row.chapter_no}`,
          tag: chapterTag({ wordCount: row.word_count, publishedAt: row.published_at }),
          isVip: !row.is_free,
          isPay: !row.is_free && row.is_unlocked === true,
        }, index)
      })
    },
    async getContent(ctx, { chapterId: url }) {
      const origin = await originFor(ctx)
      const path = await canonicalPath(ctx, origin, url, /^\/book\/\d+\/[\w-]+\.html$/)
      const number = path.match(/^\/read\/(\d+)$/)?.[1] ?? ''
      ctx.require(number, 'chapter.url')
      return readPage(ctx, `${origin}${path}`, number)
    },
    getDiscoveryEntries(ctx) {
      return discoveryEntries(ctx, ctx.http.create(apiDefaults(baseUrl)))
    },
    async browse(ctx, { url, page }) {
      const origin = await originFor(ctx)
      const api = ctx.http.create(apiDefaults(origin))
      const target = findTarget(ctx, url, page)
      if (!target)
        return []
      const result = data<{ books: ApiBook[] }>(ctx, await api(target))
      ctx.require(Array.isArray(result.books), 'find.list')
      return result.books.map(row => toBook(ctx, origin, row))
    },
    async getLogin(ctx) { return { kind: 'webview', url: `${await originFor(ctx)}/login?redirect=%2F` } },
    async login(ctx) {
      try {
        const origin = await originFor(ctx)
        const api = ctx.http.create({
          ...apiDefaults(origin),
          session: siteSession(origin),
        })
        const user = data<Record<string, unknown>>(ctx, await api('/users/me'))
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
