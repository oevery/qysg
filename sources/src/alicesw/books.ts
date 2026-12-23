import type { Book, SessionResponse, SourceContext } from '@oevery/qysg-source-kit'
import { createBook, resolveUrl } from '@oevery/qysg-source-kit'

type Context = Pick<SourceContext, 'cache' | 'require' | 'parseJson'>
export const baseUrl = 'https://www.alicesw.com'
export const pageSize = 12

// 推荐站点 2026-12-21 的有效分类，legacy 对应旧 /lists/ 编号。
export const categories = [
  { id: 17, name: '校园', legacy: 61 },
  { id: 18, name: '玄幻', legacy: 62 },
  { id: 19, name: '乡村', legacy: 63 },
  { id: 20, name: '都市', legacy: 64 },
  { id: 21, name: '乱伦', legacy: 65 },
  { id: 22, name: '武侠', legacy: 68 },
  { id: 23, name: '系统', legacy: 69 },
  { id: 24, name: '穿越', legacy: 70 },
  { id: 25, name: '科幻', legacy: 71 },
  { id: 27, name: '同人', legacy: 73 },
  { id: 28, name: '奇幻', legacy: 75 },
  { id: 26, name: '明星', legacy: 72 },
  { id: 7, name: '百合', legacy: 47 },
  { id: 4, name: '重口', legacy: 21 },
  { id: 5, name: '反差', legacy: 22 },
  { id: 3, name: '纯爱', legacy: 19 },
  { id: 10, name: '伪娘', legacy: 52 },
  { id: 6, name: '凌辱', legacy: 46 },
  { id: 11, name: '媚黑', legacy: 53 },
  { id: 12, name: 'NTR', legacy: 54 },
  { id: 13, name: '熟女', legacy: 56 },
  { id: 16, name: '言情', legacy: 59 },
  { id: 15, name: '调教', legacy: 58 },
  { id: 30, name: '耽美', legacy: 82 },
  { id: 2, name: '堕落', legacy: 18 },
  { id: 29, name: '经典', legacy: 79 },
  { id: 14, name: '其他', legacy: 57 },
]

export function apiDefaults(origin: string) {
  return {
    baseUrl: `${origin}/api/v1`,
    query: { zh: 'hans' },
  }
}
export function data<T>(ctx: Context, response: SessionResponse, field = 'api.data'): T {
  const result = ctx.parseJson(response, field) as { data: T, code?: unknown }
  ctx.require(result?.data != null && (result.code === undefined || result.code === 0 || result.code === 200), field, 'parse', response)
  return result.data
}

export function validId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

export interface ApiBook {
  id: number
  book_no: number
  title: string
  author_name?: string
  author?: { pen_name: string }
  original_author?: string
  is_imported?: boolean
  category_id?: number
  status?: string
  is_finished?: boolean
  category?: { id?: number, name: string }
  synopsis?: string
  tags?: { name?: string, is_active?: boolean }[]
  last_chapter_at?: string
  chapter_count?: number
  comment_count?: number
  cover_url?: string
  word_count?: number
}

export function rememberBook(ctx: Context, origin: string, number: number | string, id: number) {
  const { memory } = ctx.cache
  memory.set(`${origin}/${number}`, String(id))
  if (memory.size > 256)
    memory.delete(memory.keys().next().value!)
}

export function toBook(ctx: Context, origin: string, row: ApiBook, bookUrl = `${baseUrl}/books/${row.book_no}`): Book {
  ctx.require(validId(row.id) && validId(row.book_no) && typeof row.title === 'string' && row.title.trim(), 'book.identity')
  rememberBook(ctx, origin, row.book_no, row.id)
  const cover = resolveUrl(origin, row.cover_url ?? '')
  return createBook({
    bookUrl,
    name: row.title,
    author: (row.is_imported && row.original_author) || row.author_name || row.author?.pen_name || row.original_author || '',
    intro: row.synopsis ?? '',
    kind: row.category?.name ?? categories.find(item => item.id === row.category_id)?.name ?? '',
    coverUrl: cover.startsWith(`${baseUrl}/`)
      ? origin + cover.slice(baseUrl.length)
      : cover,
    wordCount: String(row.word_count ?? ''),
    tocUrl: `${baseUrl}/api/v1/books/${row.id}/chapters?zh=hans`,
  })
}
