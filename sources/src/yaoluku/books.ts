import type { PageOptions, PageQuery, SourceContext } from '@oevery/qysg-source-kit'
import { bookList, createBook, resolvePagination } from '@oevery/qysg-source-kit'

export const baseUrl = 'https://www.yaoluku.com'
export const categories = [
  '全部',
  '玄幻奇幻',
  '武侠仙侠',
  '都市青春',
  '科幻悬疑',
  '穿越历史',
  '耽美纯情',
  '游戏竞技',
  '精品其他',
  '午夜',
]

type Context = Pick<SourceContext, 'requestPage' | 'require' | 'notify'>
const empty = { items: [], hasMore: false }

export async function request(ctx: Context, url: string, options: PageOptions) {
  ctx.require(new URL(url).origin === baseUrl, 'request.origin')
  const result = await ctx.requestPage(url, { ...options, throwOnHttpError: false })
  const { response } = result
  if (response.statusCode === 403) {
    // CookieJar 接收 Set-Cookie 后，按站点的同路径重载提示重发一次。搜索也是只读操作。
    const reload = response.text.match(/window\.location\.href\s*=\s*["']([^"']+)["']/)
    if (reload?.[1] === new URL(url).pathname)
      return ctx.requestPage(url, options)
  }
  ctx.require(response.statusCode >= 200 && response.statusCode < 300, 'http.status', 'http', response)
  return result
}

export function summary(text: string) {
  return text.replace(/永久地址\s*yaolu8\.com\s*$/i, '').trim()
}

function card(row: PageQuery) {
  const title = row.find('h2, h3').closest('a')
  const bookUrl = title.url(baseUrl)
  const name = title.text()
  const [kind, status] = row.find('.img_span span').text().split(/\s*\/\s*/)
  const intro = summary(row.find('.indent, .searchresult_p').text())
  const prefix = `${name}简介：`
  return {
    name,
    bookUrl,
    tocUrl: bookUrl,
    kind,
    status,
    author: row.find('a[href^="/author/"]').text() || row.find('p .fa-user-circle-o').closest('p').text({ exclude: '.s_gray' }),
    coverUrl: row.find('img').url(baseUrl, 'data-original', 'src'),
    wordCount: row.find('.orange, .s_gray').text().match(/[\d.]+\s*万?字/)?.[0] ?? '',
    latestChapterTitle: row.find('a[href$=".html"]').text(),
    intro: intro.startsWith(prefix)
      ? intro.slice(prefix.length)
      : intro,
  }
}

function bookCards(ctx: Context, document: PageQuery) {
  return bookList(ctx, document, card, {
    within: '.side_commend ul.flex',
    items: 'li',
    containerField: 'books.list',
    invalid: 'skip',
  })
}

export async function searchBooks(ctx: Context, keyword: string, page: number) {
  if (!keyword.trim() || page !== 1)
    return empty
  const { page: document } = await request(ctx, `${baseUrl}/search/`, {
    method: 'POST',
    form: {
      searchkey: keyword.trim(),
      searchtype: 'all',
    },
    debugType: 'list',
  })
  if (!document.find('.side_commend').exists() && document.text().includes('搜索间隔')) {
    ctx.notify('搜索间隔过短，请稍后再试')
    ctx.require(false, 'search.rate')
  }
  return {
    items: bookCards(ctx, document),
    hasMore: false,
  }
}

export async function authorBooks(ctx: Context, name: string) {
  const { page } = await request(ctx, `${baseUrl}/author/${encodeURIComponent(name)}/`, { debugType: 'list' })
  return {
    items: bookCards(ctx, page),
    hasMore: false,
  }
}

export async function browseBooks(ctx: Context, url: string, page: number) {
  const target = resolvePagination(url, page)
  const { page: document } = await request(ctx, target, { debugType: 'list' })
  if (Number(document.find('#pagelink strong').text() || 1) !== page)
    return empty
  const items = bookCards(ctx, document)
  // 完本分类首页的下一页链接会丢失 /quanben，只用它判断能否翻页。
  const hasMore = document.findAll('#pagelink a').some(link => link.attr('href').endsWith(`/${page + 1}/`))
  return { items, hasMore }
}

function compactList(container: PageQuery) {
  return container.findAll('li, ul > div').flatMap((row) => {
    const book = row.findAll('a[href^="/book/"]').find(link => link.text())
    if (!book)
      return []
    const bookUrl = book.url(baseUrl)
    return createBook({
      name: book.text(),
      bookUrl,
      tocUrl: bookUrl,
      author: row.find('a[href^="/author/"]').text() || row.find('i').text().replace(/^\/\s*/, ''),
      latestChapterTitle: row.find('a[href$=".html"]').text(),
      coverUrl: row.find('img').url(baseUrl, 'data-original', 'src'),
    })
  })
}

export async function recommendations(ctx: Context) {
  const { page } = await request(ctx, `${baseUrl}/`, { debugType: 'list' })
  const lists = page.findAll('aside .popular')
  ctx.require(lists.length >= 2 && page.find('.lastupdate').exists(), 'home.lists')
  const groups = page.findAll('.sortvisit').map(group => ({
    name: group.find('a').text(),
    items: compactList(group),
  }))
  return {
    featured: bookCards(ctx, page),
    hot: compactList(lists[0]),
    updated: compactList(page.find('.lastupdate')),
    latest: compactList(lists[1]),
    groups,
  }
}
