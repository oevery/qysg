import type { HttpClient, SourceContext } from '@oevery/qysg-source-kit'
import { find, resolvePagination, withQuery } from '@oevery/qysg-source-kit'
import { baseUrl, routeEntries } from './routes.ts'

export const pageSize = 12
const hot = 18
const rankingShortcuts = [
  ['热度周榜', hot, 'week'],
  ['新书周榜', 19, 'week'],
  ['飙升周榜', 20, 'week'],
  ['收藏总榜', 21, 'total'],
  ['字数榜', 22, ''],
  ['热度日榜', hot, 'day'],
  ['热度月榜', hot, 'month'],
] as const

// 推荐站点 2026-12-21 的有效分类，legacy 对应旧 /lists/ 编号。
const categories = [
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

export async function discoveryEntries(ctx: SourceContext, api: HttpClient) {
  const list = (title: string, path: string) => find.list(title, api.url(path, { page: '{{page}}', page_size: pageSize }))
  const latest = '/books?sort_by=last_chapter_at&sort_order=desc'
  return [
    ...find.group('排行榜', [
      ...await routeEntries(ctx),
      ...rankingShortcuts.map(([title, id, period]) => {
        const path = `/operations/blocks/${id}/books`
        return list(title, period
          ? `${path}?period=${period}`
          : path)
      }),
    ]),
    ...find.group('分类周榜', categories.map(item =>
      list(`${item.name}周榜`, `/operations/blocks/${hot}/books?period=week&category_id=${item.id}`))),
    ...find.group('分类', [
      list('全部', latest),
      ...categories.map(item => list(item.name, `${latest}&category_id=${item.id}`)),
    ]),
  ]
}

/** 菜单和历史入口使用稳定原点，仅把校验后的 API 相对路径交给当前线路。 */
export function findTarget(ctx: SourceContext, url: string, page: number) {
  const target = new URL(resolvePagination(url, page), baseUrl)
  ctx.require(target.origin === baseUrl, 'find.url')
  const pagination = { page, page_size: pageSize }
  const rank = target.pathname.match(/^\/other\/rank_hits\/order\/hits(?:_(day|week|month))?\.html$/)
  if (rank) {
    const path = rank[1]
      ? `/operations/blocks/${hot}/books?period=${rank[1]}`
      : '/books?sort_by=view_count&sort_order=desc'
    return withQuery(path, pagination)
  }
  const category = target.pathname.match(/^\/lists\/(\d+)\.html$/)
  if (category) {
    const item = categories.find(item => item.legacy === Number(category[1]))
    return item
      ? withQuery(`/books?category_id=${item.id}`, pagination)
      : null
  }
  const path = target.pathname.match(/^\/api\/v1(\/(?:books|operations\/blocks\/\d+\/books))$/)?.[1]
  ctx.require(path, 'find.url')
  target.searchParams.set('page', String(page))
  return `${path}${target.search}`
}
