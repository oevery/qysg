import type { Book, Find } from '#src/types/index'
import { bookList, createBook, defineSource, extractChapters, findGroup, readContent, resolvePagination, resolveUrl, SourceError } from '#src/source-kit/index'

const baseUrl = 'https://www.alicesw.com'

/** 仅降级本源可选服务的不可用或调用失败，取消、预算等控制错误继续传播。 */
function serviceCanDegrade(error: unknown, field: 'cookie' | 'cache'): boolean {
  return error instanceof SourceError && error.context.field === field && (error.code === 'transport' || error.code === 'unsupported')
}

/** 页面目录链接优先，否则仅按本源已知小说地址推导，最终保留书籍地址兜底。 */
function resolveTocUrl(bookUrl: string, href = ''): string {
  const match = bookUrl.match(/\/novel\/(\d+)\.html/)
  const tocUrl = href || (match ? `/other/chapters/id/${match[1]}.html` : '')
  return resolveUrl(baseUrl, tocUrl) || bookUrl
}

export default defineSource({
  name: '爱丽丝书屋',
  id: 'alicesw',
  url: baseUrl,
  enabledLogin: true,

  testSeeds: {
    search: { key: '我的', page: 1 },
    info: `${baseUrl}/novel/49989.html`,
    chapter: `${baseUrl}/other/chapters/id/49989.html`,
    content: `${baseUrl}/book/51226/7c7c49563a3ec.html`,
    find: `${baseUrl}/other/rank_hits/order/hits_day.html`,
  },

  operations: {
    async search(ctx, key, pageNumber) {
      const searchUrl = resolveUrl(baseUrl, `/search.html?q=${encodeURIComponent(key)}&f=_all&p=${pageNumber}`)
      const document = await ctx.fetchPage(searchUrl, 'list')

      return bookList(ctx, document, (item) => {
        const titleLink = item.find('h5 a')

        const name = titleLink.text().replace(/^\d+\.\s*/, '')
        const bookUrl = titleLink.url(baseUrl)

        return {
          bookUrl,
          name,
          author: item.find('a[href*=\'f=author\']').text(),
          intro: item.find('.content-txt').text(),
          tocUrl: resolveTocUrl(bookUrl),
        }
      }, { container: '.searchForm, .list-group-item', items: '.list-group-item', containerField: 'search.list', invalid: 'skip' })
    },

    async info(ctx, bookUrl) {
      const document = await ctx.fetchPage(bookUrl, 'info')
      const book: Book = createBook({
        bookUrl,
        name: document.find('.novel_title').text(),
        author: document.find('.novel_info a[href*=\'f=author\']').text(),
        kind: document.find('.novel_info a[href*=\'/lists/\']').text(),
        intro: document.find('.jianjie p').text(),
        tocUrl: '',
      })

      book.tocUrl = resolveTocUrl(bookUrl, document.find('a[href*=\'/other/chapters/id/\']').attr('href'))
      book.coverUrl = document.find('.box_intro img.lazyload_book_cover').url(baseUrl, 'src', 'data-src')

      ctx.require(book.name && book.tocUrl, 'book.name')
      return book
    },

    async chapter(ctx, tocUrl) {
      const document = await ctx.fetchPage(tocUrl, 'chapter')
      return extractChapters(ctx, document, { baseUrl, container: '.mulu_list', items: '.mulu_list a[href^=\'/book/\']', validation: 'links' })
    },

    async content(ctx, url) {
      const document = await ctx.fetchPage(url, 'content')
      return readContent(ctx, document, 'div.read-content, .j_readContent, .user_ad_content', {
        exclude: '#user_ad, .author-say-wrap',
      })
    },

    async getfinds() {
      const ranks: Find[] = findGroup('排行榜', [
        ['本日排行', `${baseUrl}/other/rank_hits/order/hits_day.html`],
        ['本周排行', `${baseUrl}/other/rank_hits/order/hits_week.html`],
        ['本月排行', `${baseUrl}/other/rank_hits/order/hits_month.html`],
        ['总排行', `${baseUrl}/other/rank_hits/order/hits.html`],
      ])
      const kinds: Find[] = findGroup('分类', [
        ['科幻', `${baseUrl}/lists/71.html?page={{page}}`],
        ['校园', `${baseUrl}/lists/61.html?page={{page}}`],
        ['玄幻', `${baseUrl}/lists/62.html?page={{page}}`],
        ['乡村', `${baseUrl}/lists/63.html?page={{page}}`],
        ['都市', `${baseUrl}/lists/64.html?page={{page}}`],
        ['乱伦', `${baseUrl}/lists/65.html?page={{page}}`],
        ['历史', `${baseUrl}/lists/67.html?page={{page}}`],
        ['武侠', `${baseUrl}/lists/68.html?page={{page}}`],
        ['系统', `${baseUrl}/lists/69.html?page={{page}}`],
        ['明星', `${baseUrl}/lists/72.html?page={{page}}`],
        ['同人', `${baseUrl}/lists/73.html?page={{page}}`],
        ['强奸', `${baseUrl}/lists/74.html?page={{page}}`],
        ['奇幻', `${baseUrl}/lists/75.html?page={{page}}`],
        ['经典', `${baseUrl}/lists/79.html?page={{page}}`],
        ['穿越', `${baseUrl}/lists/70.html?page={{page}}`],
        ['凌辱', `${baseUrl}/lists/46.html?page={{page}}`],
        ['反差', `${baseUrl}/lists/22.html?page={{page}}`],
        ['堕落', `${baseUrl}/lists/18.html?page={{page}}`],
        ['纯爱', `${baseUrl}/lists/19.html?page={{page}}`],
        ['伪娘', `${baseUrl}/lists/52.html?page={{page}}`],
        ['萝莉', `${baseUrl}/lists/48.html?page={{page}}`],
        ['熟女', `${baseUrl}/lists/56.html?page={{page}}`],
        ['禁忌', `${baseUrl}/lists/51.html?page={{page}}`],
        ['NTR', `${baseUrl}/lists/54.html?page={{page}}`],
        ['媚黑', `${baseUrl}/lists/53.html?page={{page}}`],
        ['绿帽', `${baseUrl}/lists/55.html?page={{page}}`],
        ['调教', `${baseUrl}/lists/58.html?page={{page}}`],
        ['女主', `${baseUrl}/lists/59.html?page={{page}}`],
        ['正太', `${baseUrl}/lists/50.html?page={{page}}`],
        ['下克上', `${baseUrl}/lists/43.html?page={{page}}`],
        ['百合', `${baseUrl}/lists/47.html?page={{page}}`],
        ['重口', `${baseUrl}/lists/21.html?page={{page}}`],
        ['其他', `${baseUrl}/lists/57.html?page={{page}}`],
      ])
      const finds = [...ranks, ...kinds]
      return finds
    },

    async find(ctx, url, pageNumber) {
      const finalUrl = resolvePagination(url, pageNumber)
      const document = await ctx.fetchPage(finalUrl, 'list')

      return bookList(ctx, document, (item) => {
        const titleLink = item.find('li.two a')

        const bookUrl = titleLink.url(baseUrl)

        return {
          bookUrl,
          name: titleLink.text(),
          author: item.find('li.four').text(),
          kind: item.find('li.sev').text(),
          tocUrl: bookUrl,
          latestChapterTitle: item.find('li.three').text(),
        }
      }, { container: '.rec_rullist', items: '.rec_rullist ul', containerField: 'find.list', invalid: 'skip' })
    },

    async getloginurl(ctx) {
      const loginUrl = resolveUrl(baseUrl, '/login.html')
      try {
        const cookies = await ctx.cookie.get(baseUrl)
        if (cookies && cookies.length > 50)
          return baseUrl
      }
      catch (error) {
        if (!serviceCanDegrade(error, 'cookie'))
          throw error
      }
      return loginUrl
    },

    async login(ctx) {
      const res = await ctx.http.get(baseUrl)
      if (res.data.includes('退出登录') || res.data.includes('个人中心') || res.data.includes('user/user/logout')) {
        // 登录已由页面确认，两次辅助写入独立降级，仍按原顺序尝试。
        try {
          await ctx.cache.set('alicesw_login_status', 'true')
        }
        catch (error) {
          if (!serviceCanDegrade(error, 'cache'))
            throw error
        }
        try {
          await ctx.cache.set('alicesw_login_time', Date.now().toString())
        }
        catch (error) {
          if (!serviceCanDegrade(error, 'cache'))
            throw error
        }
        return true
      }
      return false
    },
  },
})
