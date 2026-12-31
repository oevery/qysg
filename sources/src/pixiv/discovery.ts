import type { Book } from '@oevery/qysg-source-kit'
import type { BrowseQuery, ResultPage } from '@oevery/qysg-source-kit/ui'
import type { Context } from './api.ts'
import type { Channel, Work } from './books.ts'
import { formatMeta, formatWordCount } from '@oevery/qysg-source-kit'
import { api, origin } from './api.ts'
import { listBook, queryWorks, visibleWork } from './books.ts'

export const boards = { discover: '发现', daily: '日榜', weekly: '周榜' }
export type Board = keyof typeof boards
export interface Card extends Book {
  workId: string
  userId: string
  rank?: number
  tags: string[]
  language?: string
  series: boolean
  pages: number
  badge: string
}

interface Rank {
  rank: number
  title: string
  user_id: string | number
  user_name: string
  url: string
}

interface NovelRank extends Rank {
  id: string
  character_count: string
  language: string
  series_id?: number
  series_title?: string
  tag_a: string[]
  comment: string
}

interface ArtRank extends Rank {
  illust_id: number
  illust_type: string
  illust_page_count: string
  is_masked: boolean
  tags: string[]
  illust_series?: {
    illust_series_id: string
    illust_series_title: string
    illust_series_content_count: string
  }
}

export function card(ctx: Context, channel: Channel, work: Work): Card {
  const item = listBook(ctx, work, channel)
  const series = item.bookUrl.includes('/series/')
  const pages = Number(work.pageCount) || 1
  const language = work.language ?? ''
  const languages: Record<string, string> = {
    'zh-cn': '简中',
    'zh-tw': '繁中',
    'ja': '日语',
    'en': '英语',
    'ko': '韩语',
  }
  if (channel === 'novel') {
    item.kind = formatMeta([
      languages[language] || language,
      series ? '系列' : '单篇',
    ])
    if (work.textCount && !series)
      item.wordCount = formatWordCount(work.textCount, true)
  }
  else {
    item.kind = ''
  }
  const count = channel === 'illust'
    ? `${pages} 张`
    : `${pages} 页`
  return {
    ...item,
    workId: work.id,
    userId: work.userId,
    rank: work.rank,
    language,
    pages,
    series,
    tags: work.tags?.filter(tag => typeof tag === 'string').slice(0, 3) ?? [],
    badge: work.seriesCount
      ? `${work.seriesCount} 话`
      : count,
  }
}

async function ranking(ctx: Context, channel: Channel, mode: 'daily' | 'weekly', p: number) {
  if (channel === 'novel') {
    const body = await api<{ display_a: { rank_a: NovelRank[], next: number | null } }>(ctx, 'ranking/novel', { mode, content: 'novel', p })
    ctx.require(Array.isArray(body.display_a?.rank_a), 'ranking.novels')
    const rows = body.display_a.rank_a.map(row => ({
      id: String(row.id),
      userId: String(row.user_id),
      userName: row.user_name,
      title: row.title,
      url: row.url,
      language: row.language,
      description: row.comment,
      rank: row.rank,
      textCount: Number(row.character_count),
      seriesId: row.series_id
        ? String(row.series_id)
        : undefined,
      seriesTitle: row.series_title,
      tags: row.tag_a,
    }))
    return { rows, hasMore: Number(body.display_a.next) > p }
  }
  const response = await ctx.http(`${origin}/ranking.php`, {
    query: {
      mode,
      content: channel,
      p,
      format: 'json',
    },
    headers: { Referer: `${origin}/` },
  })
  const body = ctx.parseJson(response) as { contents: ArtRank[], next: number | null }
  ctx.require(Array.isArray(body?.contents), 'ranking.art', 'parse', response)
  const rows = body.contents.map(row => ({
    id: String(row.illust_id),
    userId: String(row.user_id),
    userName: row.user_name,
    title: row.title,
    rank: row.rank,
    tags: row.tags,
    url: row.url,
    isMasked: row.is_masked,
    seriesId: row.illust_series?.illust_series_id,
    seriesTitle: row.illust_series?.illust_series_title,
    seriesCount: Number(row.illust_series?.illust_series_content_count),
    pageCount: Number(row.illust_page_count),
    illustType: Number(row.illust_type),
  }))
  return { rows, hasMore: Number(body.next) > p }
}

export function matches(channel: Channel, work: Work) {
  if (!visibleWork(work))
    return false
  if (channel === 'novel')
    return true
  return Number(work.illustType) === (channel === 'manga'
    ? 1
    : 0)
}

interface NovelHome {
  page: { recommend: { ids: string[] } }
  thumbnails: { novel: (Work & { xRestrict: number })[] }
}

// 部分登录会话的发现接口成功返回空数组。首页混有多个栏目，仅取推荐区的全年龄小说。
async function recommendedNovels(ctx: Context) {
  const home = await api<NovelHome>(ctx, 'top/novel', { mode: 'all' })
  const ids = home.page?.recommend?.ids
  const works = home.thumbnails?.novel
  ctx.require(Array.isArray(ids) && Array.isArray(works), 'discover.recommend')
  const byId = new Map(works.filter(work => work.xRestrict === 0).map(work => [work.id, work]))
  return ids.map(id => byId.get(id)).filter(work => work !== undefined)
}

async function discover(ctx: Context, channel: Channel) {
  if (channel === 'novel') {
    const { novels } = await api<{ novels: Work[] }>(ctx, 'novel/discovery', { mode: 'safe' })
    ctx.require(Array.isArray(novels), 'discover.novels')
    const rows = novels.length
      ? novels
      : await recommendedNovels(ctx)
    const chinese = (work: Work) => Number(work.language?.startsWith('zh') ?? false)
    return rows.sort((a, b) => chinese(b) - chinese(a))
  }
  // 发现接口每次返回一批混合图片，漫画稀少时有限补取。
  const works: Work[] = []
  for (let batch = 0; batch < 3 && works.length < 4; batch++) {
    const { illusts } = await api<{ illusts: Work[] }>(ctx, 'illust/discovery', { mode: 'safe' })
    ctx.require(Array.isArray(illusts), 'discover.art')
    if (!illusts.length)
      break
    works.push(...illusts.filter(item => matches(channel, item)))
  }
  return works
}

function workPage(ctx: Context, channel: Channel, rows: Work[], hasMore: boolean): ResultPage<Card> {
  const items: Card[] = []
  const skippedKeys: string[] = []
  for (const work of rows) {
    if (matches(channel, work))
      items.push(card(ctx, channel, work))
    else if (work.id)
      skippedKeys.push(work.id)
  }
  return { items, skippedKeys, hasMore }
}

export function createSearch(channel: Channel, language: string) {
  const lang = channel === 'novel' && language !== 'all'
    ? language
    : undefined
  const languages = lang === 'zh'
    ? ['zh-cn', 'zh-tw']
    : [lang]
  let remaining = languages
  let revision = 0
  return async (ctx: Context, { keyword, scope, page }: BrowseQuery): Promise<ResultPage<Card>> => {
    // 每次新查询或刷新从全部语言开始，只在整页成功后更新后续请求。
    const current = ++revision
    const active = page === 1
      ? languages
      : remaining
    const results = await ctx.parallel(active, value => queryWorks(ctx, channel, keyword, page, scope, value))
    const rows = results.flatMap(result => result.data)
    if (results.length > 1)
      rows.sort((a, b) => (b.createDate ?? '').localeCompare(a.createDate ?? ''))
    const next = active.filter((_, i) => page < results[i].lastPage)
    const result = workPage(ctx, channel, rows, next.length > 0)
    if (current === revision)
      remaining = next
    return result
  }
}

export async function loadFeed(ctx: Context, channel: Channel, board: Board, page: number): Promise<ResultPage<Card>> {
  const { rows, hasMore } = board === 'discover'
    ? { rows: await discover(ctx, channel), hasMore: true }
    : await ranking(ctx, channel, board, page)
  return workPage(ctx, channel, rows, hasMore)
}
