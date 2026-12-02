import type { Book, Find } from '@oevery/qysg-source-kit'
import { bookList, chapterPages, createBook, defineSource, findGroup, percentEncodeGBK, readContent, resolvePagination, resolveUrl } from '@oevery/qysg-source-kit'

const baseUrl = 'https://wap.po18x.vip'

export default defineSource({
  name: 'PO18脸红心跳',
  id: 'po18x',
  url: baseUrl,

  testSeeds: {
    search: { key: '我的', page: 1 },
    info: `${baseUrl}/book/123027/`,
    chapter: `${baseUrl}/123/123027/`,
    content: `${baseUrl}/123/123027/24648456.html`,
    find: `${baseUrl}/sort/1_{{page}}/`,
  },

  operations: {
    async search(ctx, key, pageNumber) {
      if (pageNumber > 1)
        return []

      const searchUrl = resolveUrl(baseUrl, '/s.php')
      const gbkKey = percentEncodeGBK(key)
      const body = `s=${gbkKey}&type=articlename`
      const { page: document } = await ctx.requestPage(searchUrl, {
        method: 'post',
        debugType: 'list',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      })
      return bookList(ctx, document, (item) => {
        const titleLink = item.find('a[href*="/book/"]')
        const name = titleLink.text().replace(/^\[.*?\]\s*/, '').trim()
        const bookUrl = titleLink.url(baseUrl)

        return {
          bookUrl,
          name,
          author: item.find('.author a').text(),
          tocUrl: bookUrl,
        }
      }, { container: '.searchresult', items: '.searchresult .sone', containerField: 'search.list', invalid: 'skip' })
    },

    async info(ctx, bookUrl) {
      const document = await ctx.fetchPage(bookUrl, 'info')

      // 从 infotype 中提取类型
      const infoRows = document.findAll('.infotype p')
      let kind = ''
      let latestChapterTitle = ''
      infoRows.forEach((row) => {
        const text = row.text()
        if (text.startsWith('类型'))
          kind = text.replace(/^类型[：:]/, '').trim()
        if (text.startsWith('最新章节'))
          latestChapterTitle = row.find('a').text()
      })

      // 获取章节目录 URL
      const tocUrl = document.find('.info_menu1 .gochapter a').url(baseUrl)

      const book: Book = createBook({
        bookUrl,
        name: document.find('.cataloginfo h3').text(),
        author: document.find('.infotype a[href*="/author/"]').text(),
        kind,
        coverUrl: document.find('.infohead .pic img').url(baseUrl, 'src'),
        intro: document.find('.intro p').text(),
        tocUrl: tocUrl || bookUrl,
        latestChapterTitle,
      })

      ctx.require(book.name && book.tocUrl, 'book.name')
      return book
    },

    async chapter(ctx, tocUrl) {
      return chapterPages(ctx, tocUrl, {
        baseUrl,
        container: 'ul.chapters',
        items: 'ul.chapters li a',
        next(document) {
          const chapterLinks = document.findAll('.page a').filter(link => link.text().includes('下一页'))
          return chapterLinks[chapterLinks.length - 1]?.attr('href') ?? ''
        },
      })
    },

    async content(ctx, url) {
      const document = await ctx.fetchPage(url, 'content')
      return readContent(ctx, document, '#novelcontent p')
    },

    async getfinds() {
      const ranks: Find[] = findGroup('排行', [
        ['日点击榜', `${baseUrl}/top/dayvisit_{{page}}/`],
        ['周点击榜', `${baseUrl}/top/weekvisit_{{page}}/`],
        ['月点击榜', `${baseUrl}/top/monthvisit_{{page}}/`],
        ['总点击榜', `${baseUrl}/top/allvisit_{{page}}/`],
        ['总收藏榜', `${baseUrl}/top/goodnum_{{page}}/`],
        ['字数排行', `${baseUrl}/top/size_{{page}}/`],
        ['日推荐榜', `${baseUrl}/top/dayvote_{{page}}/`],
        ['周推荐榜', `${baseUrl}/top/weekvote_{{page}}/`],
        ['月推荐榜', `${baseUrl}/top/monthvote_{{page}}/`],
        ['总推荐榜', `${baseUrl}/top/allvote_{{page}}/`],
        ['最新入库', `${baseUrl}/top/postdate_{{page}}/`],
        ['最近更新', `${baseUrl}/top/lastupdate_{{page}}/`],
        ['完本', `${baseUrl}/full/{{page}}/`],
      ])
      const kinds: Find[] = findGroup('分类', [
        ['都市', `${baseUrl}/sort/1_{{page}}/`],
        ['浓情', `${baseUrl}/sort/2_{{page}}/`],
        ['言情', `${baseUrl}/sort/3_{{page}}/`],
        ['校园', `${baseUrl}/sort/4_{{page}}/`],
        ['武侠', `${baseUrl}/sort/5_{{page}}/`],
        ['玄幻', `${baseUrl}/sort/6_{{page}}/`],
        ['穿越', `${baseUrl}/sort/7_{{page}}/`],
        ['惊悚', `${baseUrl}/sort/8_{{page}}/`],
        ['悬疑', `${baseUrl}/sort/9_{{page}}/`],
        ['重生', `${baseUrl}/sort/10_{{page}}/`],
        ['历史', `${baseUrl}/sort/11_{{page}}/`],
        ['网游', `${baseUrl}/sort/12_{{page}}/`],
        ['科幻', `${baseUrl}/sort/13_{{page}}/`],
        ['耽美', `${baseUrl}/sort/14_{{page}}/`],
        ['高干', `${baseUrl}/sort/15_{{page}}/`],
        ['种田', `${baseUrl}/sort/16_{{page}}/`],
        ['百合', `${baseUrl}/sort/17_{{page}}/`],
        ['其他', `${baseUrl}/sort/18_{{page}}/`],
      ])
      return [...ranks, ...kinds]
    },

    async find(ctx, url, pageNumber) {
      const finalUrl = resolvePagination(url, pageNumber)
      const document = await ctx.fetchPage(finalUrl)

      if (url.includes('/sort/')) {
        return bookList(ctx, document, (item) => {
          const titleLink = item.find('.content h6 a, h6 a')
          const bookUrl = titleLink.url(baseUrl)

          return {
            bookUrl,
            name: titleLink.text(),
            author: item.find('.author a').text(),
            coverUrl: item.find('.pic img').url(baseUrl, 'src'),
            intro: item.find('.simple').text(),
            tocUrl: bookUrl,
          }
        }, { container: '.branch_menu, .article', items: '.article', containerField: 'find.list', invalid: 'skip' })
      }
      else {
        return bookList(ctx, document, (item) => {
          const titleLink = item.find('.p2 a')
          const bookUrl = titleLink.url(baseUrl)

          const kind = item.find('.p1').text().replace(/\[\]/g, '').trim()

          return {
            bookUrl,
            name: titleLink.text(),
            author: item.find('.p3 a').text(),
            kind,
            tocUrl: bookUrl,
          }
        }, { container: '.branch_menu, .articlegeneral', items: '.articlegeneral', containerField: 'find.list', invalid: 'skip' })
      }
    },
  },
})
