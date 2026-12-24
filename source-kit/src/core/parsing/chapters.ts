import type { Chapter, PageQuery, Q, SourceContext } from '../../types/index.ts'
import type { ListRoot, ListScope } from './collection.ts'
import { resolveUrl } from '../url.ts'
import { listItems } from './collection.ts'

type ChapterFields = Pick<Chapter, 'name' | 'chapterId'> & Partial<Omit<Chapter, 'index'>>

type ChapterList<Item extends Q> = ListScope & {
  /** 省略时按链接读取。返回 null 跳过占位行，index 为当页原始行号。 */
  map?: (item: Item, baseUrl: string, index: number) => ChapterFields | null
}

type ChapterOptions<Item extends Q> = ChapterList<Item> & {
  baseUrl: string
  /**
   * links：缺容器或原始链接为空报 chapter.list，坏条目仍跳过。
   * named-items：容器报 chapter.list，逐条缺名报 chapter.name，空结果报 chapter.items。
   * container：只检查容器，分页允许空中间页，最终结果仍需非空。
   */
  validation: 'links' | 'named-items' | 'container'
}

type ChapterPagination = ChapterList<PageQuery> & { baseUrl?: string } & (
  | { next: (document: PageQuery) => string, pages?: never, concurrency?: never }
  | {
    /** 按页序返回除首页外的地址，相对地址以首页为基准。 */
    pages: (first: PageQuery) => readonly string[]
    concurrency?: number
    next?: never
  }
)

/** 统一 HTML 与 JSON 目录项的缺省字段。索引由当前目录顺序决定。 */
export function createChapter(fields: ChapterFields, index: number): Chapter {
  return {
    isPay: false,
    isVip: false,
    isVolume: false,
    tag: '',
    ...fields,
    index,
  }
}

/** 单页与分页共享选取、站点既有检查策略和有效链接提取。 */
export function extractChapters<Item extends Q>(
  ctx: Pick<SourceContext, 'require'>,
  document: ListRoot<Item>,
  options: ChapterOptions<Item>,
): Chapter[] {
  const items = listItems(ctx, document, options, 'chapter.list')
  if (options.validation === 'links')
    ctx.require(items.length, 'chapter.list')
  const chapters: Chapter[] = []
  items.forEach((item, index) => {
    const fields = options.map
      ? options.map(item, options.baseUrl, index)
      : {
          name: item.text(),
          chapterId: item.url(options.baseUrl),
        }
    if (!fields)
      return
    if (options.validation === 'named-items')
      ctx.require(fields.name, 'chapter.name')
    if (fields.name && fields.chapterId)
      chapters.push(createChapter(fields, chapters.length))
  })
  if (options.validation === 'named-items')
    ctx.require(chapters.length, 'chapter.items')
  return chapters
}

/** 游标逐页读取，已知地址按输入页序合并。两条路径共用预算、防循环和去重。 */
export async function chapterPages(ctx: SourceContext, url: string, options: ChapterPagination): Promise<Chapter[]> {
  const visited = new Set<string>()
  const ids = new Set<string>()
  const chapters: Chapter[] = []

  function reserve(address: string) {
    ctx.require(address && !visited.has(address), 'chapter.cycle', 'pagination')
    ctx.require(visited.size < ctx.maxPages, 'chapter.pages', 'budget')
    visited.add(address)
    return address
  }

  async function load(address: string, first = false) {
    const { response, page } = await ctx.requestPage(address, {
      debugType: first ? 'chapter' : undefined,
    })
    const rows = extractChapters({
      require: (condition, field, code) => ctx.require(condition, field, code, response),
    }, page, {
      ...options,
      baseUrl: options.baseUrl ?? address,
      validation: 'container',
    })
    return { page, rows }
  }

  function merge(rows: Chapter[]) {
    for (const chapter of rows) {
      if (!ids.has(chapter.chapterId)) {
        ids.add(chapter.chapterId)
        chapter.index = chapters.length
        chapters.push(chapter)
      }
    }
  }

  let current = url
  while (current) {
    reserve(current)
    const { page, rows } = await load(current, visited.size === 1)
    merge(rows)
    if (options.pages) {
      const addresses = options.pages(page).map(address => reserve(resolveUrl(url, address)))
      const groups = await ctx.parallel(addresses, async (address) => {
        return (await load(address)).rows
      }, { concurrency: options.concurrency })
      groups.forEach(merge)
      break
    }
    current = resolveUrl(current, options.next(page))
  }
  ctx.require(chapters.length, 'chapter.items')
  return chapters
}
