import type { SourceContext } from '@oevery/qysg-source-kit'
import type { Context } from './api.ts'
import { action, bookIntro, createBook } from '@oevery/qysg-source-kit'
import { api, image, origin } from './api.ts'
import { introComments } from './comments.ts'

export const novel = (id: string) => `${origin}/novel/show.php?id=${id}`
export const artwork = (id: string) => `${origin}/artworks/${id}`
const novelSeries = (id: string) => `${origin}/novel/series/${id}`

export function route(url: string) {
  if (!url.startsWith(`${origin}/`))
    throw new Error('pixiv.origin')
  const path = url.slice(origin.length)
  const match = path.match(/^\/(novel\/show\.php\?id=|novel\/series\/|artworks\/|user\/\d+\/series\/)(\d+)$/)
  if (!match)
    throw new Error('pixiv.route')
  const [, prefix, id] = match
  return {
    id,
    comic: !prefix.startsWith('novel'),
    series: prefix.endsWith('series/'),
  }
}

export interface Work {
  id: string
  userId: string
  title: string
  userName: string
  commentOff?: number
  commentCount?: number
  description?: string
  caption?: string
  url?: string
  coverUrl?: string
  cover?: { urls: { '240mw': string } }
  urls?: { small: string }
  seriesId?: string
  seriesTitle?: string
  seriesNavData?: { seriesId: string, title: string }
  illustType?: number
  pageCount?: number
  language?: string
  tags?: string[]
  textCount?: number
  createDate?: string
  rank?: number
  isMasked?: boolean
  seriesCount?: number
}

export interface MangaSeries {
  page: { seriesId: number, total: number, series: { workId: string, order: number }[] }
  illustSeries: Work[]
  users: { userId: string, name: string }[]
  thumbnails: { illust: Work[] }
}

export async function seriesPage(ctx: Context, id: string, p: number) {
  const result = await api<MangaSeries>(ctx, `series/${id}`, { p })
  ctx.require(String(result.page?.seriesId) === id && Array.isArray(result.page.series), 'series.page')
  return result
}

export const channels = { novel: '小说', manga: '漫画', illust: '插画' }
export type Channel = keyof typeof channels
export interface AuthorRef { id: string, channel: Channel }

function book(ctx: Context, work: Work, url: string, channel: Channel) {
  ctx.require(work?.title?.trim() && /^\d+$/.test(work.id), 'work.identity')
  const description = work.description || work.caption
  return createBook({
    bookUrl: url,
    tocUrl: url,
    name: work.title,
    author: work.userName || '',
    kind: channels[channel],
    type: channel === 'novel'
      ? '0'
      : '2',
    coverUrl: image(work.cover?.urls['240mw'] || work.coverUrl || work.urls?.small || work.url),
    intro: description
      ? ctx.parsePage(description).text({ layout: 'paragraphs' })
      : '',
  })
}

export function isAuthor(value: unknown): value is AuthorRef {
  const ref = value as Partial<AuthorRef> | null
  return typeof ref?.id === 'string' && /^[1-9]\d*$/.test(ref.id)
    && typeof ref.channel === 'string' && Object.hasOwn(channels, ref.channel)
}

async function detailWork(ctx: Context, url: string) {
  const { comic, series, id } = route(url)
  if (comic && series) {
    const result = await seriesPage(ctx, id, 1)
    const item = result.illustSeries.find(row => String(row.id) === id)
    ctx.require(item && url === `${origin}/user/${item.userId}/series/${id}`, 'series.id')
    const author = result.users.find(user => user.userId === item!.userId)
    return {
      item: { ...item!, userName: author?.name ?? '' },
      comic,
      series,
    }
  }
  const resource = comic
    ? 'illust'
    : series ? 'novel/series' : 'novel'
  const item = await api<Work>(ctx, `${resource}/${id}`)
  ctx.require(String(item.id) === id, 'work.id')
  return { item, comic, series }
}

export async function detail(ctx: SourceContext, url: string) {
  const { item, comic, series } = await detailWork(ctx, url)
  const channel = comic
    ? item.illustType === 0
      ? 'illust'
      : 'manga'
    : 'novel'
  const result = book(ctx, item, url, channel)
  if (comic && /^\d+$/.test(item.seriesNavData?.seriesId ?? '') && /^\d+$/.test(item.userId)) {
    result.tocUrl = `${origin}/user/${item.userId}/series/${item.seriesNavData!.seriesId}`
    result.intro = `所属系列：${item.seriesNavData!.title}（目录含全系列）\n${result.intro}`
  }
  const author = { id: item.userId, channel }
  const actions = []
  if (isAuthor(author)) {
    actions.push({
      label: item.userName || '作者作品',
      action: action('author', JSON.stringify(author)),
    })
  }
  const comments = series
    ? undefined
    : await introComments(ctx, comic ? 'illust' : 'novel', item)
  if (comments) {
    actions.push({
      label: result.tocUrl === url
        ? '评论'
        : '本话评论',
      ...comments,
    })
  }
  if (actions.length) {
    result.intro = bookIntro({
      summary: String(result.intro),
      actions,
    })
  }
  return result
}

export function listBook(ctx: Context, work: Work, channel: Channel) {
  const series = work.seriesId && work.seriesTitle && /^\d+$/.test(work.seriesId)
  if (channel === 'novel' && series)
    return book(ctx, { ...work, title: work.seriesTitle! }, novelSeries(work.seriesId!), channel)
  if (channel === 'manga' && series && /^\d+$/.test(work.userId)) {
    const url = `${origin}/user/${work.userId}/series/${work.seriesId}`
    return book(ctx, { ...work, title: work.seriesTitle! }, url, channel)
  }
  return book(ctx, work, channel === 'novel'
    ? novel(work.id)
    : artwork(work.id), channel)
}

export async function queryWorks(ctx: Context, channel: Channel, word: string, page: number, scope: string, language?: string) {
  const path = { novel: 'novels', manga: 'manga', illust: 'illustrations' }[channel]
  const result = await api<Record<string, { data: Work[], lastPage: number }>>(ctx, `search/${path}/${encodeURIComponent(word)}`, {
    word,
    order: 'date_d',
    mode: 'safe',
    p: page,
    s_mode: scope,
    ...channel === 'novel'
      ? { gs: 0 }
      : { type: channel },
    ...language
      ? { work_lang: language }
      : {},
  })
  const rows = result[channel]?.data
  ctx.require(Array.isArray(rows), 'search.list')
  return result[channel]
}

export function visibleWork(work: Work) {
  return !work.isMasked && !!work.title?.trim()
}

// 分页按投稿推进，展示和原生输出才将同系列合并为第一条。
export function uniqueBooks<T extends { bookUrl: string }>(items: readonly T[]) {
  const books = new Map<string, T>()
  for (const item of items) {
    if (!books.has(item.bookUrl))
      books.set(item.bookUrl, item)
  }
  return Array.from(books.values())
}

export async function search(ctx: Context, word: string, page: number, comic: boolean) {
  const channel = comic ? 'manga' : 'novel'
  const { data } = await queryWorks(ctx, channel, word, page, comic ? 's_tc' : 's_tag')
  return uniqueBooks(data.filter(visibleWork).map(work => listBook(ctx, work, channel)))
}
