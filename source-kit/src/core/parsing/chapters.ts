import type { Chapter, Q, SourceContext } from '../../types/index.ts'
import { resolveUrl } from '../url.ts'

interface ChapterOptions {
  baseUrl: string
  container: string
  items: string
  /**
   * links：缺容器或原始链接为空报 chapter.list，坏条目仍跳过。
   * named-items：容器报 chapter.list，逐条缺名报 chapter.name，空结果报 chapter.items。
   * container：只检查容器，分页允许空中间页，最终结果仍需非空。
   */
  validation: 'links' | 'named-items' | 'container'
}

/** 统一 HTML 与 JSON 目录项的缺省字段。索引由当前目录顺序决定。 */
export function createChapter(fields: Pick<Chapter, 'name' | 'chapterId'> & Partial<Omit<Chapter, 'index'>>, index: number): Chapter {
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
export function extractChapters(ctx: SourceContext, document: Q, options: ChapterOptions): Chapter[] {
  const chapterLinks = document.findAll(options.items)
  ctx.require(document.find(options.container).exists() && (options.validation !== 'links' || chapterLinks.length), 'chapter.list')
  if (options.validation === 'named-items')
    chapterLinks.forEach(link => ctx.require(link.text(), 'chapter.name'))
  const chapters: Chapter[] = []
  chapterLinks.forEach((link) => {
    const name = link.text()
    const chapterId = link.url(options.baseUrl)
    if (!name || !chapterId)
      return
    chapters.push(createChapter({ name, chapterId }, chapters.length))
  })
  if (options.validation === 'named-items')
    ctx.require(chapters.length, 'chapter.items')
  return chapters
}

/** 源负责选择器和下一页识别，公共遍历负责预算、防循环与去重。 */
export async function chapterPages(
  ctx: SourceContext,
  url: string,
  options: { baseUrl?: string, container: string, items: string, next: (document: Q) => string },
): Promise<Chapter[]> {
  const visited = new Set<string>()
  const ids = new Set<string>()
  const chapters: Chapter[] = []
  let current = url
  while (current) {
    ctx.require(!visited.has(current), 'chapter.cycle', 'pagination')
    ctx.require(visited.size < ctx.maxPages, 'chapter.pages', 'budget')
    const document = await ctx.fetchPage(current, {
      debugType: visited.size === 0
        ? 'chapter'
        : undefined,
    })
    visited.add(current)
    for (const chapter of extractChapters(ctx, document, { ...options, baseUrl: options.baseUrl ?? current, validation: 'container' })) {
      if (!ids.has(chapter.chapterId)) {
        ids.add(chapter.chapterId)
        chapters.push({ ...chapter, index: chapters.length })
      }
    }
    const next = options.next(document)
    current = next
      ? resolveUrl(current, next)
      : ''
  }
  ctx.require(chapters.length, 'chapter.items')
  return chapters
}
