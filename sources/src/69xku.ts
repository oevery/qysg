import type { Book, Find, Q, SourceContext } from '@oevery/qysg-source-kit'
import { bookList, createBook, decodeBase64Utf8, defineSource, extractChapters, findGroup, readContent, resolvePagination, resolveUrl } from '@oevery/qysg-source-kit'

const baseUrl = 'https://www.69xku.com'

function parseBooks(document: Q, ctx: SourceContext): Book[] {
  return bookList(ctx, document, (item) => {
    const titleLink = item.find('.bookname a')
    const bookUrl = titleLink.url(baseUrl)
    return {
      bookUrl,
      name: titleLink.text(),
      author: item.find('.author').text().replace(/作者：/, ''),
      tocUrl: bookUrl,
      latestChapterTitle: item.find('.cat a').text(),
    }
  }, { container: '.content', items: '.bookbox', containerField: 'books.list', invalid: 'skip' })
}

export default defineSource({
  name: '69库',
  id: '69xku',
  url: baseUrl,

  testSeeds: {
    search: { key: '我的', page: 1 },
    info: `${baseUrl}/book/3571/`,
    chapter: `${baseUrl}/book/3571/`,
    content: `${baseUrl}/book/3571/599078.html`,
    find: `${baseUrl}/sort/1/{{page}}/`,
  },

  operations: {
    async search(ctx, key, pageNumber) {
      if (pageNumber > 1)
        return []

      const searchUrl = resolveUrl(baseUrl, '/search/')
      const contentType = 'application/x-www-form-urlencoded'
      const body = `searchkey=${encodeURIComponent(key)}&action=login&submit=`
      const { page: document } = await ctx.requestPage(searchUrl, {
        method: 'post',
        debugType: 'list',
        headers: { 'Content-Type': contentType },
        body,
      })

      if (document.text().includes('搜索间隔')) {
        ctx.notify('搜索间隔: 30 秒，请稍后再试')
        ctx.require(false, 'search.rate')
      }

      return parseBooks(document, ctx)
    },

    async info(ctx, bookUrl) {
      const document = await ctx.fetchPage(bookUrl, 'info')

      const book: Book = createBook({
        bookUrl,
        name: document.find('meta[property="og:novel:book_name"]').attr('content'),
        author: document.find('meta[property="og:novel:author"]').attr('content'),
        kind: document.find('meta[property="og:novel:category"]').attr('content'),
        coverUrl: document.find('.bookcover .thumbnail').attr('src'),
        intro: document.find('.bookinfo .bookintro').text(),
        tocUrl: bookUrl,
        latestChapterTitle: document.find('meta[property="og:novel:lastest_chapter_name"]').attr('content'),
      })

      ctx.require(book.name && book.tocUrl, 'book.name')
      return book
    },

    async chapter(ctx, tocUrl) {
      const document = await ctx.fetchPage(tocUrl, 'chapter')
      return extractChapters(ctx, document, { baseUrl, container: '#list-chapterAll', items: '#list-chapterAll dd a', validation: 'links' })
    },

    async content(ctx, url) {
      const { response, page: document } = await ctx.requestPage(url, { debugType: 'content' })
      let contentNode = document.find('#rtext')
      if (contentNode.exists() && !contentNode.text()) {
        // parsePage 会剔除脚本，只从原响应中的已知脚本块读取数据。
        const script = response.data.match(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi)?.find(text => /getElementById\(['"]rtext['"]\)\.innerHTML\s*=\s*decodeBase64Utf8\(encoded\)/.test(text))
        const encoded = script?.match(/\bvar\s+encoded\s*=\s*(['"])(.*?)\1/)?.[2]
        if (encoded !== undefined)
          contentNode = ctx.parsePage(decodeBase64Utf8(encoded))
      }
      return readContent(ctx, document, contentNode, { sanitize: true })
    },

    async getfinds() {
      const kinds: Find[] = findGroup('分类（全部）', [
        ['玄幻奇幻', `${baseUrl}/sort/1/{{page}}/`],
        ['武侠仙侠', `${baseUrl}/sort/2/{{page}}/`],
        ['都市青春', `${baseUrl}/sort/3/{{page}}/`],
        ['科幻悬疑', `${baseUrl}/sort/4/{{page}}/`],
        ['穿越历史', `${baseUrl}/sort/5/{{page}}/`],
        ['耽美纯情', `${baseUrl}/sort/6/{{page}}/`],
        ['游戏竞技', `${baseUrl}/sort/7/{{page}}/`],
        ['精品其他', `${baseUrl}/sort/8/{{page}}/`],
        ['午夜', `${baseUrl}/sort/9/{{page}}/`],
      ])

      const kindsWanJie: Find[] = findGroup('分类（完结）', [
        ['玄幻奇幻', `${baseUrl}/quanben/sort/1/{{page}}/`],
        ['武侠仙侠', `${baseUrl}/quanben/sort/2/{{page}}/`],
        ['都市青春', `${baseUrl}/quanben/sort/3/{{page}}/`],
        ['科幻悬疑', `${baseUrl}/quanben/sort/4/{{page}}/`],
        ['穿越历史', `${baseUrl}/quanben/sort/5/{{page}}/`],
        ['耽美纯情', `${baseUrl}/quanben/sort/6/{{page}}/`],
        ['游戏竞技', `${baseUrl}/quanben/sort/7/{{page}}/`],
        ['精品其他', `${baseUrl}/quanben/sort/8/{{page}}/`],
        ['午夜', `${baseUrl}/quanben/sort/9/{{page}}/`],
      ])

      const finds = [...kinds, ...kindsWanJie]
      return finds
    },

    async find(ctx, url, pageNumber) {
      const finalUrl = resolvePagination(url, pageNumber)
      const document = await ctx.fetchPage(finalUrl, 'list')

      return parseBooks(document, ctx)
    },
  },
})
