import type { Context } from './api.ts'
import type { Channel, Work } from './books.ts'
import { SourceError } from '@oevery/qysg-source-kit'
import { api, image, siteFailure } from './api.ts'
import { seriesPage } from './books.ts'
import { card, matches } from './discovery.ts'

interface User {
  userId: string
  name: string
  imageBig?: string
  image?: string
  comment?: string
}

interface Series {
  id: string
  userId: string
  title: string
  firstIllustId: string
  latestIllustId: string
  total: number
}

interface Index {
  novels: Record<string, null>
  manga: Record<string, null>
  illusts: Record<string, null>
  mangaSeries: Series[]
  novelSeries: { id: string, publishedContentCount: number }[]
}

export async function authorProfile(ctx: Context, id: string) {
  const path = `user/${id}`
  const [index, profile] = await Promise.all([
    api<Index>(ctx, `${path}/profile/all`),
    api<User>(ctx, path, { full: 1 }).catch(siteFailure),
  ])
  function ordered(entries: Record<string, null>) {
    ctx.require(entries && typeof entries === 'object', 'author.index')
    return Object.keys(entries).filter(key => /^\d+$/.test(key)).sort((a, b) => Number(b) - Number(a))
  }
  const user = !(profile instanceof SourceError) && profile.userId === id
    ? profile
    : undefined
  return {
    id,
    name: user?.name || `作者 ${id}`,
    avatar: image(user?.imageBig || user?.image),
    comment: user?.comment?.trim(),
    ids: {
      novel: ordered(index.novels),
      manga: ordered(index.manga),
      illust: ordered(index.illusts),
    },
    chapters: new Map((index.novelSeries ?? []).map(row => [row.id, row.publishedContentCount])),
    series: (index.mangaSeries ?? []).filter(row => row.userId === id && /^\d+$/.test(row.id)).map(row => ({
      ...row,
      episodes: new Set([row.firstIllustId, row.latestIllustId]),
      page: 0,
    })),
  }
}

export type Profile = Awaited<ReturnType<typeof authorProfile>>

// 只补查本批命中或已开始读取的系列。话序可重排，归属以实际目录为准。
async function resolveSeries(ctx: Context, profile: Profile, works: Work[]) {
  let candidates = profile.series.filter(series =>
    series.page || works.some(work => series.episodes.has(work.id) || work.seriesId === series.id))
  let budget = 3
  while (budget && works.some(work => !work.seriesId && !profile.series.some(row => row.episodes.has(work.id)))) {
    const batch = candidates.filter(row => row.episodes.size < row.total).slice(0, budget)
    if (!batch.length)
      break
    budget -= batch.length
    const progress = await ctx.parallel(batch, async (series) => {
      const result = await seriesPage(ctx, series.id, series.page + 1).catch(siteFailure)
      if (result instanceof SourceError)
        return false
      const { page } = result
      const before = series.episodes.size
      for (const episode of page.series)
        series.episodes.add(episode.workId)
      series.page++
      series.total = page.total
      return series.episodes.size > before
    })
    candidates = batch.filter((_, i) => progress[i])
  }
}

const pageSize = 24

export async function authorWorks(ctx: Context, profile: Profile, channel: Channel, page: number) {
  const index = profile.ids[channel]
  const scanned = Math.min(page * pageSize, index.length)
  const ids = index.slice((page - 1) * pageSize, scanned)
  const path = channel === 'novel'
    ? 'novels'
    : 'illusts'
  const { works } = await api<{ works: Record<string, Work> }>(ctx, `user/${profile.id}/profile/${path}`, [
    ...ids.map(id => ['ids[]', id] as const),
    ['work_category', channel],
    [
      'is_first_page',
      Number(page === 1),
    ],
  ])
  ctx.require(works && typeof works === 'object', 'author.works')
  const rows = ids.filter(id => works[id]?.id === id).map(id => works[id]).filter(work => work.userId === profile.id && matches(channel, work))
  if (channel === 'manga')
    await resolveSeries(ctx, profile, rows)
  const items = rows.map((work) => {
    const series = channel === 'manga' && profile.series.find(row =>
      work.seriesId
        ? row.id === work.seriesId
        : row.episodes.has(work.id))
    if (series) {
      work.seriesId = series.id
      work.seriesTitle = series.title
      work.seriesCount = series.total
    }
    const item = card(ctx, channel, work)
    item.author = ''
    const count = channel === 'novel' && work.seriesId && profile.chapters.get(work.seriesId)
    if (count)
      item.kind += ` · ${count} 章`
    return item
  })
  return { items, scanned, hasMore: scanned < index.length }
}
