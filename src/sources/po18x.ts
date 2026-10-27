import type { Book, Chapter, Find } from '#src/core/source'
import { percentEncodeGBK } from '#src/core/encoding'
import { contentIsFailure, extractChapters, extractContent, resolvePagination, resolveUrl } from '#src/core/parsing'
import { defineSource } from '#src/core/source'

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
    async search(ctx, key, page) {
      if (page > 1)
        return []

      const searchUrl = resolveUrl(baseUrl, '/s.php')
      const gbkKey = percentEncodeGBK(key)
      const body = `s=${gbkKey}&type=articlename`
      const res = await ctx.http.post(searchUrl, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      })
      const $tempContainer = ctx.parsePage(res.data, 0)

      const books: Book[] = []
      ctx.require($tempContainer.find('.searchresult').raw, 'search.list')
      const $items = $tempContainer.findAll('.searchresult .sone')

      $items.forEach(($item) => {
        const $link = $item.find('a[href*="/book/"]')
        const name = $link.text().replace(/^\[.*?\]\s*/, '').trim()
        const bookUrl = resolveUrl(baseUrl, $link.attr('href'))
        const author = $item.find('.author a').text()

        if (!name || !bookUrl)
          return

        books.push({
          bookUrl,
          name,
          author,
          kind: '',
          coverUrl: '',
          intro: '',
          tocUrl: bookUrl,
          wordCount: '',
          type: '0',
          latestChapterTitle: '',
        })
      })

      return books
    },

    async info(ctx, bookUrl) {
      const $tempContainer = await ctx.fetchPage(bookUrl, 1)

      const name = $tempContainer.find('.cataloginfo h3').text()
      const author = $tempContainer.find('.infotype a[href*="/author/"]').text()

      // 从 infotype 中提取类型
      const $infoPs = $tempContainer.findAll('.infotype p')
      let kind = ''
      let latestChapterTitle = ''
      $infoPs.forEach(($p) => {
        const text = $p.text()
        if (text.startsWith('类型'))
          kind = text.replace(/^类型[：:]/, '').trim()
        if (text.startsWith('最新章节'))
          latestChapterTitle = $p.find('a').text()
      })

      const coverUrl = $tempContainer.find('.infohead .pic img').attr('src')
      const intro = $tempContainer.find('.intro p').text()

      // 获取章节目录 URL
      const tocUrl = $tempContainer.find('.info_menu1 .gochapter a').attr('href')

      const book: Book = {
        bookUrl,
        name,
        author,
        kind,
        coverUrl: resolveUrl(baseUrl, coverUrl),
        intro,
        tocUrl: resolveUrl(baseUrl, tocUrl) || bookUrl,
        wordCount: '',
        type: '0',
        latestChapterTitle,
      }

      ctx.require(book.name && book.tocUrl, 'book.name')
      return book
    },

    async chapter(ctx, tocUrl) {
      const chapters: Chapter[] = []
      let currentUrl = tocUrl
      let pageIndex = 0
      const visited = new Set<string>()
      const chapterIds = new Set<string>()

      // 遍历所有分页
      while (currentUrl) {
        ctx.require(!visited.has(currentUrl), 'chapter.cycle', 'pagination')
        ctx.require(visited.size < ctx.maxPages, 'chapter.pages', 'budget')
        visited.add(currentUrl)
        const $tempContainer = await ctx.fetchPage(currentUrl, pageIndex === 0 ? 2 : undefined)
        ctx.require($tempContainer.find('ul.chapters').raw, 'chapter.list')

        const $chapterItems = $tempContainer.findAll('ul.chapters li a')
        for (const chapter of extractChapters(baseUrl, $chapterItems)) {
          if (!chapterIds.has(chapter.chapterId)) {
            chapterIds.add(chapter.chapterId)
            chapters.push({ ...chapter, index: chapters.length })
          }
        }

        // 查找下一页链接
        const $nextPage = $tempContainer.findAll('.page a')
        let nextUrl = ''
        $nextPage.forEach(($a) => {
          const text = $a.text()
          if (text.includes('下一页'))
            nextUrl = $a.attr('href')
        })

        if (nextUrl) {
          currentUrl = resolveUrl(currentUrl, nextUrl)
          pageIndex++
        }
        else {
          break
        }
      }

      ctx.require(chapters.length, 'chapter.items')
      return chapters
    },

    async content(ctx, url) {
      const $tempContainer = await ctx.fetchPage(url, 3)
      const content = extractContent($tempContainer.find('#novelcontent p'))
      ctx.require(!contentIsFailure($tempContainer, content), 'content.text')
      return content
    },

    async getfinds() {
      const ranks: Find[] = [
        { title: '排行', url: '' },
        { title: '日点击榜', url: `${baseUrl}/top/dayvisit_{{page}}/`, type: 0 },
        { title: '周点击榜', url: `${baseUrl}/top/weekvisit_{{page}}/`, type: 0 },
        { title: '月点击榜', url: `${baseUrl}/top/monthvisit_{{page}}/`, type: 0 },
        { title: '总点击榜', url: `${baseUrl}/top/allvisit_{{page}}/`, type: 0 },
        { title: '总收藏榜', url: `${baseUrl}/top/goodnum_{{page}}/`, type: 0 },
        { title: '字数排行', url: `${baseUrl}/top/size_{{page}}/`, type: 0 },
        { title: '日推荐榜', url: `${baseUrl}/top/dayvote_{{page}}/`, type: 0 },
        { title: '周推荐榜', url: `${baseUrl}/top/weekvote_{{page}}/`, type: 0 },
        { title: '月推荐榜', url: `${baseUrl}/top/monthvote_{{page}}/`, type: 0 },
        { title: '总推荐榜', url: `${baseUrl}/top/allvote_{{page}}/`, type: 0 },
        { title: '最新入库', url: `${baseUrl}/top/postdate_{{page}}/`, type: 0 },
        { title: '最近更新', url: `${baseUrl}/top/lastupdate_{{page}}/`, type: 0 },
        { title: '完本', url: `${baseUrl}/full/{{page}}/`, type: 0 },
      ]
      const kinds: Find[] = [
        { title: '分类', url: '' },
        { title: '都市', url: `${baseUrl}/sort/1_{{page}}/`, type: 0 },
        { title: '浓情', url: `${baseUrl}/sort/2_{{page}}/`, type: 0 },
        { title: '言情', url: `${baseUrl}/sort/3_{{page}}/`, type: 0 },
        { title: '校园', url: `${baseUrl}/sort/4_{{page}}/`, type: 0 },
        { title: '武侠', url: `${baseUrl}/sort/5_{{page}}/`, type: 0 },
        { title: '玄幻', url: `${baseUrl}/sort/6_{{page}}/`, type: 0 },
        { title: '穿越', url: `${baseUrl}/sort/7_{{page}}/`, type: 0 },
        { title: '惊悚', url: `${baseUrl}/sort/8_{{page}}/`, type: 0 },
        { title: '悬疑', url: `${baseUrl}/sort/9_{{page}}/`, type: 0 },
        { title: '重生', url: `${baseUrl}/sort/10_{{page}}/`, type: 0 },
        { title: '历史', url: `${baseUrl}/sort/11_{{page}}/`, type: 0 },
        { title: '网游', url: `${baseUrl}/sort/12_{{page}}/`, type: 0 },
        { title: '科幻', url: `${baseUrl}/sort/13_{{page}}/`, type: 0 },
        { title: '耽美', url: `${baseUrl}/sort/14_{{page}}/`, type: 0 },
        { title: '高干', url: `${baseUrl}/sort/15_{{page}}/`, type: 0 },
        { title: '种田', url: `${baseUrl}/sort/16_{{page}}/`, type: 0 },
        { title: '百合', url: `${baseUrl}/sort/17_{{page}}/`, type: 0 },
        { title: '其他', url: `${baseUrl}/sort/18_{{page}}/`, type: 0 },
      ]
      return [...ranks, ...kinds]
    },

    async find(ctx, url, page) {
      const finalUrl = resolvePagination(url, page)
      const $tempContainer = await ctx.fetchPage(finalUrl)

      const books: Book[] = []

      if (url.includes('/sort/')) {
        ctx.require($tempContainer.find('.branch_menu, .article').raw, 'find.list')
        const $bookItems = $tempContainer.findAll('.article')

        $bookItems.forEach(($item) => {
          const $titleLink = $item.find('.content h6 a, h6 a')
          const name = $titleLink.text().trim()
          const bookUrl = resolveUrl(baseUrl, $titleLink.attr('href'))

          if (!name || !bookUrl)
            return

          const author = $item.find('.author a').text()
          const coverUrl = $item.find('.pic img').attr('src')
          const intro = $item.find('.simple').text()

          books.push({
            bookUrl,
            name,
            author,
            kind: '',
            coverUrl: resolveUrl(baseUrl, coverUrl),
            intro,
            tocUrl: bookUrl,
            wordCount: '',
            type: '0',
            latestChapterTitle: '',
          })
        })
      }
      else {
        ctx.require($tempContainer.find('.branch_menu, .articlegeneral').raw, 'find.list')
        const $bookItems = $tempContainer.findAll('.articlegeneral')
        $bookItems.forEach(($item) => {
          const $titleLink = $item.find('.p2 a')
          const name = $titleLink.text()
          const bookUrl = resolveUrl(baseUrl, $titleLink.attr('href'))

          if (!name || !bookUrl)
            return

          const author = $item.find('.p3 a').text()
          const kind = $item.find('.p1').text().replace(/\[\]/g, '').trim()

          books.push({
            bookUrl,
            name,
            author,
            kind,
            coverUrl: '',
            intro: '',
            tocUrl: bookUrl,
            wordCount: '',
            type: '0',
            latestChapterTitle: '',
          })
        })
      }

      return books
    },
  },
})
