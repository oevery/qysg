import type { HttpClient, SourceContext } from '@oevery/qysg-source-kit'
import type { AliceContext } from './index.ts'
import { action, find, resolvePagination, SourceError, withQuery } from '@oevery/qysg-source-kit'
import { baseUrl, categories, pageSize } from './books.ts'
import { routeEntries } from './routes.ts'

export async function discoveryEntries(ctx: AliceContext, api: HttpClient) {
  function page(title: string, tab: string) {
    try {
      return find.webview(title, ctx.page.url('discover', {
        title,
        input: { tab },
      }))
    }
    catch (error) {
      // 未编译页面的 Node 回放保留原有菜单动作。
      if (error instanceof SourceError && error.code === 'unsupported' && error.context.field === 'page')
        return find.button(title, action('discover', tab))
      throw error
    }
  }
  const list = (title: string, path: string) => find.list(title, api.url(path, { page: '{{page}}', page_size: pageSize }))
  const latest = '/books?sort_by=last_chapter_at&sort_order=desc'
  return [
    ...find.group('发现', [
      ...await routeEntries(ctx),
      page('找书', 'browse'),
      page('作品榜', 'books'),
      page('作者榜', 'authors'),
    ]),
    ...find.group('快捷访问', [
      list('热度周榜', '/operations/blocks/18/books?period=week'),
      list('飙升周榜', '/operations/blocks/20/books?period=week'),
      list('最近更新', latest),
    ]),
  ]
}

export function findTarget(ctx: SourceContext, url: string, page: number) {
  const target = new URL(resolvePagination(url, page), baseUrl)
  ctx.require(target.origin === baseUrl, 'find.url')
  const pagination = { page, page_size: pageSize }
  const rank = target.pathname.match(/^\/other\/rank_hits\/order\/hits(?:_(day|week|month))?\.html$/)
  if (rank) {
    const path = rank[1]
      ? `/operations/blocks/18/books?period=${rank[1]}`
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
