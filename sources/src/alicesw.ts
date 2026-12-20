import type { Book, HttpClient, SessionResponse, SourceContext } from '@oevery/qysg-source-kit'
import { createBook, createBookDetail, createChapter, decodeBase64, defineSource, findGroup, resolvePagination, resolveUrl, SourceError } from '@oevery/qysg-source-kit'
import { action, bookIntro, chapterTag } from '@oevery/qysg-source-kit/ui'
import { openComments } from './alicesw/comments.ts'
import { readPage } from './alicesw/reader.ts'

const baseUrl = 'https://www.alicesw.com'
const apiDefaults = {
  baseUrl: `${baseUrl}/api/v1`,
  query: { zh: 'hans' },
}
const siteSession = { page: '/robots.txt', tokenKey: 'access_token' }
const readingSession = { ...siteSession, retryUnauthorizedAsGuest: true }
const readerClient = 'web-reader-1'
const ticketKey = 'alicesw:v1:reader-ticket'
const ticketMargin = 90 * 1000
const defaultTicketTtl = 1200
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

function data<T>(ctx: SourceContext, response: SessionResponse, field = 'api.data'): T {
  const result = ctx.parseJson(response, field) as { data: T, code?: unknown }
  ctx.require(result?.data != null && (result.code === undefined || result.code === 0 || result.code === 200), field, 'parse', response)
  return result.data
}

function fnv1a(text: string) {
  let hash = 0x811C9DC5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index) & 0xFF
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

function readerProof(timestamp: number, nonce: string) {
  const first = fnv1a(`nb-rtk-v1:${readerClient}:${timestamp}:${nonce}`)
  const second = fnv1a(`nb-rtk-v1#:${nonce}:${timestamp}:${readerClient}:${first.toString(16)}`)
  return first.toString(16).padStart(8, '0') + second.toString(16).padStart(8, '0')
}

function readerNonce() {
  const bytes = new Uint8Array(8)
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  }
  else {
    for (let index = 0; index < bytes.length; index += 1)
      bytes[index] = Math.floor(Math.random() * 256)
  }
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

interface CachedTicket { token: string, expiresAt: number }

function validTicket(value: unknown): value is CachedTicket {
  if (!value || typeof value !== 'object')
    return false
  const { token, expiresAt } = value as Partial<CachedTicket>
  return typeof token === 'string' && token.length > 0 && typeof expiresAt === 'number' && Number.isFinite(expiresAt)
}

async function readerTicket(ctx: SourceContext, refresh = false): Promise<string> {
  if (!refresh) {
    const entry = await readCache(ctx, ticketKey)
    if (validTicket(entry) && entry.expiresAt - ticketMargin > Date.now())
      return entry.token
  }
  const timestamp = Math.floor(Date.now() / 1000)
  const nonce = readerNonce()
  const issuedAt = Date.now()
  const response = await ctx.http(`${apiDefaults.baseUrl}/reader/ticket`, {
    method: 'POST',
    headers: { 'X-Reader-Client': readerClient },
    json: {
      ts: timestamp,
      nonce,
      sig: readerProof(timestamp, nonce),
    },
    dynamicBody: true,
  })
  const result = ctx.parseJson(response, 'reader.ticket') as { code?: unknown, data?: { token?: unknown, expires_in?: unknown }, token?: unknown, expires_in?: unknown }
  const rawToken = result?.data?.token ?? result?.token
  const token = typeof rawToken === 'string'
    ? rawToken
    : ''
  const expires = result?.data?.expires_in ?? result?.expires_in
  ctx.require(token.length > 0 && (result?.code === undefined || result.code === 0 || result.code === 200), 'reader.ticket')
  const ttl = typeof expires === 'number' && Number.isFinite(expires) && expires > 0
    ? expires
    : defaultTicketTtl
  await writeCache(ctx, ticketKey, { token, expiresAt: issuedAt + ttl * 1000 })
  return token
}

function rc4(bytes: Uint8Array, secret: string) {
  const key = new TextEncoder().encode(secret)
  const box = new Uint8Array(256)
  for (let index = 0; index < 256; index += 1)
    box[index] = index
  let j = 0
  for (let index = 0; index < 256; index += 1) {
    j = (j + box[index] + (key.length
      ? key[index % key.length]
      : 0)) & 255
    const swap = box[index]
    box[index] = box[j]
    box[j] = swap
  }
  let i = 0
  j = 0
  for (let drop = 0; drop < 256; drop += 1) {
    i = (i + 1) & 255
    j = (j + box[i]) & 255
    const swap = box[i]
    box[i] = box[j]
    box[j] = swap
  }
  const out = new Uint8Array(bytes.length)
  for (let index = 0; index < bytes.length; index += 1) {
    i = (i + 1) & 255
    j = (j + box[i]) & 255
    const swap = box[i]
    box[i] = box[j]
    box[j] = swap
    out[index] = bytes[index] ^ box[(box[i] + box[j]) & 255]
  }
  return out
}

function decodeChapterContent(encoded: string, nonce: string, token: string) {
  return new TextDecoder('utf-8', { fatal: true }).decode(rc4(decodeBase64(encoded), `nb-rs-v1:${nonce}:${token}`))
}

interface ChapterReading {
  can_read: boolean
  content?: string
  content_encoded?: string
  content_nonce?: string
}

async function readerChapter(ctx: SourceContext, number: string) {
  const api = ctx.http.create({ ...apiDefaults, session: readingSession })
  const read = async (token: string) => {
    const headers = { 'X-Reader-Token': token, 'X-Reader-Shield': '1' }
    const response = await api(`/chapters/${number}`, { headers })
    return {
      result: data<ChapterReading>(ctx, response, 'chapter.read'),
      token,
    }
  }
  const token = await readerTicket(ctx)
  try {
    return await read(token)
  }
  catch (error) {
    if (error instanceof SourceError && error.code === 'http' && error.context.statusCode === 403)
      return read(await readerTicket(ctx, true))
    throw error
  }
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

function detailIntro(row: ApiBook, author: string) {
  const fields = []
  if (author)
    fields.push({ label: '作者', value: author, url: `${baseUrl}/search?q=${encodeURIComponent(author)}&scope=author` })
  const category = row.category?.name?.trim()
  if (category) {
    const url = validId(row.category?.id)
      ? `${baseUrl}/search?category=${row.category.id}`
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
    tags: Array.from(names, name => ({ label: name, url: `${baseUrl}/search?tag=${encodeURIComponent(name)}` })),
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

function rememberBook(ctx: SourceContext, number: number | string, id: number) {
  const { memory } = ctx.cache
  memory.set(String(number), String(id))
  if (memory.size > 256)
    memory.delete(memory.keys().next().value!)
}

function toBook(ctx: SourceContext, api: HttpClient, row: ApiBook, bookUrl = `${baseUrl}/books/${row.book_no}`): Book {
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
    tocUrl: api.url(`/books/${row.id}/chapters`),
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

async function bookId(ctx: SourceContext, api: HttpClient, input: string) {
  const path = await canonicalPath(ctx, input, /^\/(?:novel\/\d+|other\/chapters\/id\/\d+)\.html$/)
  const internal = path.match(/^\/api\/v1\/books\/(\d+)(?:\/chapters)?$/)
  if (internal)
    return internal[1]
  const number = path.match(/^\/books\/(\d+)$/)?.[1] ?? ''
  ctx.require(number, 'book.url')
  const cached = ctx.cache.memory.get(number)
  if (cached)
    return cached
  const result = data<{ id: number, book_no: number }>(ctx, await api(`/books/by-no/${number}`))
  ctx.require(validId(result.id) && String(result.book_no) === number, 'book.id')
  rememberBook(ctx, number, result.id)
  return String(result.id)
}

function optionalCacheError(error: unknown) {
  return error instanceof SourceError && error.context.field === 'cache' && (error.code === 'unsupported' || error.code === 'transport')
}

async function readCache(ctx: SourceContext, key: string): Promise<unknown> {
  try {
    const stored = await ctx.cache.get(key)
    return stored
      ? JSON.parse(stored)
      : null
  }
  catch (error) {
    if (!(error instanceof SyntaxError) && !optionalCacheError(error))
      throw error
    return null
  }
}

async function writeCache(ctx: SourceContext, key: string, value: unknown) {
  try {
    await ctx.cache.set(key, JSON.stringify(value))
  }
  catch (error) {
    if (!optionalCacheError(error))
      throw error
  }
}

interface NavigationItem { id: number, name?: string, title?: string, slug?: string, source?: string, is_active: boolean, sort_order: number, periods?: string[] }
type Navigation = 'categories' | 'rankings'
function isNavigation(items: unknown, kind: Navigation): items is NavigationItem[] {
  return Array.isArray(items) && items.every(item => item && validId(item.id) && typeof item.is_active === 'boolean' && Number.isFinite(item.sort_order)
    && (kind === 'categories'
      ? typeof item.name === 'string'
      : typeof item.title === 'string' && Array.isArray(item.periods) && item.periods.every((period: unknown) => typeof period === 'string')))
}

async function navigation(ctx: SourceContext, api: HttpClient, kind: Navigation): Promise<NavigationItem[]> {
  const key = `alicesw:v1:hans:${kind}`
  const entry = await readCache(ctx, key) as { expires?: unknown, items?: unknown } | null
  if (typeof entry?.expires === 'number' && entry.expires > Date.now() && isNavigation(entry.items, kind))
    return entry.items
  const items = data<NavigationItem[]>(ctx, await api(kind === 'categories'
    ? '/categories'
    : '/operations/blocks?placement=ranking'))
  ctx.require(isNavigation(items, kind), 'find.navigation')
  const active = items.filter(item => item.is_active).sort((a, b) => a.sort_order - b.sort_order)
  await writeCache(ctx, key, { expires: Date.now() + navigationTtl, items: active })
  return active
}

function skipUnavailableGroup(error: unknown): NavigationItem[] {
  if (error instanceof SyntaxError || (error instanceof SourceError && [
    'http',
    'transport',
    'response',
    'parse',
    'encoding',
  ].includes(error.code))) {
    return []
  }
  throw error
}

interface ApiChapter { word_count?: number, published_at?: string, chapter_no: number, display_title?: string, title: string, is_free: boolean, is_unlocked: boolean }

function listUrls(api: HttpClient) {
  return (path: string) => api.url(path, { page: '{{page}}', page_size: pageSize })
}

function rankingEntries(listUrl: HttpClient['url'], ranks: NavigationItem[], categories: NavigationItem[]) {
  const entries: [string, string][] = []
  for (const [title, source, period] of rankingShortcuts) {
    const rank = ranks.find(item => item.source === source)
    if (rank && (!period || rank.periods?.includes(period))) {
      const path = `/operations/blocks/${rank.id}/books`
      entries.push([
        title,
        listUrl(period
          ? `${path}?period=${period}`
          : path),
      ])
    }
  }
  const hot = ranks.find(item => item.source === 'hot' && item.periods?.includes('week'))
  if (hot) {
    for (const category of categories) {
      entries.push([
        `${category.name}周榜`,
        listUrl(`/operations/blocks/${hot.id}/books?period=week&category_id=${category.id}`),
      ])
    }
  }
  return entries
}

async function findTarget(ctx: SourceContext, api: HttpClient, url: string, page: number) {
  const listUrl = listUrls(api)
  let target = new URL(resolvePagination(url, page), baseUrl)
  ctx.require(target.origin === baseUrl, 'find.url')
  const rank = target.pathname.match(/^\/other\/rank_hits\/order\/hits(?:_(day|week|month))?\.html$/)
  const category = target.pathname.match(/^\/lists\/(\d+)\.html$/)
  if (rank) {
    const period = rank[1]
    if (period) {
      const hot = (await navigation(ctx, api, 'rankings')).find(item => item.source === 'hot' && item.periods?.includes(period))
      if (!hot)
        return null
      target = new URL(listUrl(`/operations/blocks/${hot.id}/books?period=${period}`))
    }
    else {
      target = new URL(listUrl('/books?sort_by=view_count&sort_order=desc'))
    }
  }
  else if (category) {
    const item = (await navigation(ctx, api, 'categories')).find(item => item.slug === `legacy-${category[1]}`)
    if (!item)
      return null
    target = new URL(listUrl(`/books?category_id=${item.id}`))
  }
  else {
    ctx.require(/^\/api\/v1\/(?:books|operations\/blocks\/\d+\/books)$/.test(target.pathname), 'find.url')
  }
  return resolvePagination(target.href, page, 'page')
}

export default defineSource({
  id: 'alicesw',
  name: '爱丽丝书屋',
  url: baseUrl,
  cookieJar: false,
  enabledLogin: true,
  actions: {
    async book(ctx, input) {
      const { id, title } = JSON.parse(input)
      ctx.require(validId(id) && typeof title === 'string', 'comment.book')
      await openComments(ctx, baseUrl, 'book', String(id), title)
    },
    async chapter(ctx, input) {
      const { number, title } = JSON.parse(input)
      ctx.require(typeof number === 'string' && /^\d+$/.test(number), 'comment.chapter')
      await openComments(ctx, baseUrl, 'chapter', number, typeof title === 'string'
        ? title
        : undefined)
    },
  },
  operations: {
    async search(ctx, { keyword: key, page }) {
      const api = ctx.http.create(apiDefaults)
      const query = {
        q: key,
        sort: 'relevance',
        page,
        page_size: pageSize,
      }
      const result = data<{ items: ApiBook[] }>(ctx, await api('/search/books', { query }))
      ctx.require(Array.isArray(result.items), 'search.list')
      return result.items.map(row => toBook(ctx, api, row))
    },
    async getBook(ctx, { bookUrl: url }) {
      const api = ctx.http.create(apiDefaults)
      const id = await bookId(ctx, api, url)
      const row = data<ApiBook>(ctx, await api(`/books/${id}`))
      ctx.require(String(row.id) === id, 'book.id')
      const book = toBook(ctx, api, row, url)
      return createBookDetail(ctx, {
        ...book,
        intro: detailIntro(row, book.author),
      })
    },
    async getChapters(ctx, { tocUrl: url }) {
      const api = ctx.http.create(apiDefaults)
      const id = await bookId(ctx, api, url)
      const rows = data<ApiChapter[]>(ctx, await api(`/books/${id}/chapters`, { session: readingSession }))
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
      const path = await canonicalPath(ctx, url, /^\/book\/\d+\/[\w-]+\.html$/)
      const number = path.match(/^\/read\/(\d+)$/)?.[1] ?? ''
      ctx.require(number, 'chapter.url')
      const page = await readPage(ctx, `${baseUrl}${path}`, number)
      if (page)
        return page
      const { result, token } = await readerChapter(ctx, number)
      ctx.require(result.can_read === true, 'content.access')
      let content = typeof result.content === 'string'
        ? result.content
        : ''
      if (!content && typeof result.content_encoded === 'string' && typeof result.content_nonce === 'string') {
        ctx.require(typeof TextEncoder === 'function' && typeof TextDecoder === 'function', 'content.codec', 'unsupported')
        try {
          content = decodeChapterContent(result.content_encoded, result.content_nonce, token)
        }
        catch {
          ctx.require(false, 'content.decode')
        }
      }
      ctx.require(content.trim(), 'content.text')
      return content.replace(/\r\n?|\n/g, '\r\n\r\n')
    },
    async getDiscoveryEntries(ctx) {
      const api = ctx.http.create(apiDefaults)
      const [ranks, kinds] = await Promise.all([
        navigation(ctx, api, 'rankings').catch(skipUnavailableGroup),
        navigation(ctx, api, 'categories').catch(skipUnavailableGroup),
      ])
      const listUrl = listUrls(api)
      const rankings = rankingEntries(listUrl, ranks, kinds)
      const latest = '/books?sort_by=last_chapter_at&sort_order=desc'
      return [
        ...(rankings.length
          ? findGroup('排行榜', rankings)
          : []),
        ...findGroup('分类', [
          [
            '全部',
            listUrl(latest),
          ],
          ...kinds.map(item => [
            item.name!,
            listUrl(`${latest}&category_id=${item.id}`),
          ] as const),
        ]),
      ]
    },
    async browse(ctx, { url, page }) {
      const api = ctx.http.create(apiDefaults)
      const target = await findTarget(ctx, api, url, page)
      if (!target)
        return []
      const result = data<{ books: ApiBook[] }>(ctx, await api(target))
      ctx.require(Array.isArray(result.books), 'find.list')
      return result.books.map(row => toBook(ctx, api, row))
    },
    async getLogin() { return { kind: 'webview', url: `${baseUrl}/login?redirect=%2F` } },
    async login(ctx) {
      try {
        const api = ctx.http.create({ ...apiDefaults, session: siteSession })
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
