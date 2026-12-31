import type { SourceContext } from '@oevery/qysg-source-kit'
import type { Context } from './api.ts'
import type { MangaSeries, Work } from './books.ts'
import { contentImage, createChapter, readTextContent } from '@oevery/qysg-source-kit'
import { api, image, siteFailure } from './api.ts'
import { artwork, novel, route, seriesPage } from './books.ts'
import { commentFooter, mangaFooter } from './comments.ts'

interface Episode {
  id: string
  title: string
  available?: boolean
}

interface Picture {
  urls: { regular?: string, original?: string }
}

async function mangaChapters(ctx: SourceContext, id: string) {
  const entries = new Map<string, number>()
  const titles = new Map<string, string>()
  const first = await seriesPage(ctx, id, 1)
  const { total, series } = first.page
  ctx.require(Number.isSafeInteger(total) && total > 0 && series.length, 'series.total')
  const pages = Math.ceil(total / series.length)
  if (pages > ctx.maxPages) {
    ctx.notify(`漫画目录共 ${pages} 页，超过 ${ctx.maxPages} 页的加载上限`)
    ctx.require(false, 'series.limit', 'budget')
  }
  function merge({ page, thumbnails }: MangaSeries) {
    const before = entries.size
    // 缩略图会混入系列外的作品，也可能缺话。只有 series 决定目录和顺序。
    for (const { workId, order } of page.series) {
      ctx.require(/^\d+$/.test(workId) && Number.isInteger(order), 'series.episode')
      entries.set(workId, order)
    }
    for (const item of thumbnails.illust)
      titles.set(item.id, item.title)
    ctx.require(page.total === total && entries.size > before && entries.size <= total, 'series.progress', 'pagination')
  }
  merge(first)
  const rest = Array.from({ length: pages - 1 }, (_, i) => i + 2)
  await ctx.parallel(rest, async page => merge(await seriesPage(ctx, id, page)))
  ctx.require(entries.size === total, 'series.incomplete', 'pagination')
  return [...entries].sort((a, b) => a[1] - b[1]).map(([workId, order], index) =>
    createChapter({
      name: titles.get(workId) || `第 ${order} 话`,
      chapterId: artwork(workId),
    }, index))
}

export async function chapters(ctx: SourceContext, tocUrl: string) {
  const { id, comic, series } = route(tocUrl)
  if (series && comic)
    return mangaChapters(ctx, id)
  if (!series) {
    return [
      createChapter({
        name: comic ? '单话' : '正文',
        chapterId: tocUrl,
      }, 0),
    ]
  }
  const rows = await api<Episode[]>(ctx, `novel/series/${id}/content_titles`)
  ctx.require(Array.isArray(rows) && rows.length, 'series.novels')
  return rows.map(({ id, title, available }, index) => {
    ctx.require(/^\d+$/.test(id) && title?.trim(), 'series.chapter')
    return createChapter({
      name: title,
      chapterId: novel(id),
      tag: available === false
        ? '暂不可读'
        : '',
    }, index)
  })
}

async function pictures(ctx: Context, id: string) {
  const pages = await api<Picture[]>(ctx, `illust/${id}/pages`)
  ctx.require(Array.isArray(pages) && pages.length, 'artwork.pages')
  return pages.map(({ urls }) => {
    const ref = image(urls.regular || urls.original)
    ctx.require(ref, 'artwork.image')
    return contentImage(ref)
  })
}

interface TextWork extends Work {
  content: string
  textEmbeddedImages?: Record<string, Picture>
}

export async function content(ctx: SourceContext, chapterId: string) {
  const { id, comic, series } = route(chapterId)
  ctx.require(!series, 'chapter.id')
  if (comic) {
    const [pages, footer] = await Promise.all([
      pictures(ctx, id),
      mangaFooter(ctx, id),
    ])
    return pages.join('') + footer
  }

  const work = await api<TextWork>(ctx, `novel/${id}`)
  ctx.require(String(work.id) === id && typeof work.content === 'string', 'novel.content')
  const text = readTextContent(ctx, work.content)
    .replaceAll('[newpage]', '\r\n\r\n')
    .replace(/\[chapter:([^\]]+)\]/g, '\r\n$1\r\n')
  const ids = [
    ...new Set(Array.from(text.matchAll(/\[pixivimage:(\d+)(?:-\d+)?\]/g), match => match[1])),
  ]
  const linked = new Map(await ctx.parallel(ids, async (key) => {
    const pages = await pictures(ctx, key).catch(siteFailure)
    return [
      key,
      Array.isArray(pages)
        ? pages
        : [],
    ] as const
  }))
  const body = text.replace(/\[(uploadedimage|pixivimage):(\d+)(?:-(\d+))?\]/g, (marker, kind, key, page) => {
    if (kind === 'pixivimage') {
      const picture = linked.get(key)?.[Number(page || 1) - 1]
      return picture
        ? `\r\n${picture}\r\n`
        : marker
    }
    const urls = work.textEmbeddedImages?.[key]?.urls
    const ref = image(urls?.regular || urls?.original)
    return ref
      ? `\r\n${contentImage(ref)}\r\n`
      : marker
  })
  const footer = await commentFooter(ctx, 'novel', work)
  return body && footer
    ? `${body}\r\n${footer}`
    : body
}
