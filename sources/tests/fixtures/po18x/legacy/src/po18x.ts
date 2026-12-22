import { bookList, chapterPages, createBookDetail, defineSource, find, readContent, resolvePagination, resolveUrl } from '@oevery/qysg-source-kit'

const baseUrl = 'https://wap.po18x.vip'

export default defineSource({
  name: 'PO18脸红心跳',
  id: 'po18x',
  url: baseUrl,

  operations: {
    async search(ctx, { keyword: key, page: pageNumber }) {
      if (pageNumber > 1)
        return []

      const searchUrl = resolveUrl(baseUrl, '/s.php')
      const document = await ctx.fetchPage(searchUrl, {
        method: 'POST',
        debugType: 'list',
        form: { s: key, type: 'articlename' },
        formEncoding: 'gbk',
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
      }, {
        container: '.searchresult',
        items: '.searchresult .sone',
        containerField: 'search.list',
        invalid: 'skip',
      })
    },

    async getBook(ctx, { bookUrl }) {
      const document = await ctx.fetchPage(bookUrl, { debugType: 'info' })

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

      return createBookDetail(ctx, {
        bookUrl,
        name: document.find('.cataloginfo h3').text(),
        author: document.find('.infotype a[href*="/author/"]').text(),
        kind,
        coverUrl: document.find('.infohead .pic img').url(baseUrl, 'src'),
        intro: document.find('.intro p').text(),
        tocUrl: tocUrl || bookUrl,
        latestChapterTitle,
      })
    },

    async getChapters(ctx, { tocUrl }) {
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

    async getContent(ctx, { chapterId: url }) {
      const document = await ctx.fetchPage(url, { debugType: 'content' })
      return readContent(ctx, document, '#novelcontent p', { baseUrl: url, imageLayout: 'block' })
    },

    async getDiscoveryEntries() {
      const ranks = find.group('排行', [
        find.list('日点击榜', `${baseUrl}/top/dayvisit_{{page}}/`),
        find.list('周点击榜', `${baseUrl}/top/weekvisit_{{page}}/`),
        find.list('月点击榜', `${baseUrl}/top/monthvisit_{{page}}/`),
        find.list('总点击榜', `${baseUrl}/top/allvisit_{{page}}/`),
        find.list('总收藏榜', `${baseUrl}/top/goodnum_{{page}}/`),
        find.list('字数排行', `${baseUrl}/top/size_{{page}}/`),
        find.list('日推荐榜', `${baseUrl}/top/dayvote_{{page}}/`),
        find.list('周推荐榜', `${baseUrl}/top/weekvote_{{page}}/`),
        find.list('月推荐榜', `${baseUrl}/top/monthvote_{{page}}/`),
        find.list('总推荐榜', `${baseUrl}/top/allvote_{{page}}/`),
        find.list('最新入库', `${baseUrl}/top/postdate_{{page}}/`),
        find.list('最近更新', `${baseUrl}/top/lastupdate_{{page}}/`),
        find.list('完本', `${baseUrl}/full/{{page}}/`),
      ])
      const kinds = find.group('分类', [
        find.list('都市', `${baseUrl}/sort/1_{{page}}/`),
        find.list('浓情', `${baseUrl}/sort/2_{{page}}/`),
        find.list('言情', `${baseUrl}/sort/3_{{page}}/`),
        find.list('校园', `${baseUrl}/sort/4_{{page}}/`),
        find.list('武侠', `${baseUrl}/sort/5_{{page}}/`),
        find.list('玄幻', `${baseUrl}/sort/6_{{page}}/`),
        find.list('穿越', `${baseUrl}/sort/7_{{page}}/`),
        find.list('惊悚', `${baseUrl}/sort/8_{{page}}/`),
        find.list('悬疑', `${baseUrl}/sort/9_{{page}}/`),
        find.list('重生', `${baseUrl}/sort/10_{{page}}/`),
        find.list('历史', `${baseUrl}/sort/11_{{page}}/`),
        find.list('网游', `${baseUrl}/sort/12_{{page}}/`),
        find.list('科幻', `${baseUrl}/sort/13_{{page}}/`),
        find.list('耽美', `${baseUrl}/sort/14_{{page}}/`),
        find.list('高干', `${baseUrl}/sort/15_{{page}}/`),
        find.list('种田', `${baseUrl}/sort/16_{{page}}/`),
        find.list('百合', `${baseUrl}/sort/17_{{page}}/`),
        find.list('其他', `${baseUrl}/sort/18_{{page}}/`),
      ])
      return [
        ...ranks,
        ...kinds,
      ]
    },

    async browse(ctx, { url, page: pageNumber }) {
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
        }, {
          container: '.branch_menu, .article',
          items: '.article',
          containerField: 'find.list',
          invalid: 'skip',
        })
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
        }, {
          container: '.branch_menu, .articlegeneral',
          items: '.articlegeneral',
          containerField: 'find.list',
          invalid: 'skip',
        })
      }
    },
  },
})
