import type { Book, Q, SourceContext } from '@oevery/qysg-source-kit'
import { bookList, createBookDetail, decodeBase64Utf8, defineSource, extractChapters, find, readContent, resolvePagination, resolveUrl } from '@oevery/qysg-source-kit'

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
  }, {
    container: '.content',
    items: '.bookbox',
    containerField: 'books.list',
    invalid: 'skip',
  })
}

export default defineSource({
  name: '69库',
  id: '69xku',
  url: baseUrl,

  operations: {
    async search(ctx, { keyword: key, page: pageNumber }) {
      if (pageNumber > 1)
        return []

      const searchUrl = resolveUrl(baseUrl, '/search/')
      const document = await ctx.fetchPage(searchUrl, {
        method: 'POST',
        debugType: 'list',
        form: { searchkey: key, action: 'login', submit: '' },
      })

      if (document.text().includes('搜索间隔')) {
        ctx.notify('搜索间隔: 30 秒，请稍后再试')
        ctx.require(false, 'search.rate')
      }

      return parseBooks(document, ctx)
    },

    async getBook(ctx, { bookUrl }) {
      const document = await ctx.fetchPage(bookUrl, { debugType: 'info' })

      return createBookDetail(ctx, {
        bookUrl,
        name: document.find('meta[property="og:novel:book_name"]').attr('content'),
        author: document.find('meta[property="og:novel:author"]').attr('content'),
        kind: document.find('meta[property="og:novel:category"]').attr('content'),
        coverUrl: document.find('.bookcover .thumbnail').attr('src'),
        intro: document.find('.bookinfo .bookintro').text(),
        tocUrl: bookUrl,
        latestChapterTitle: document.find('meta[property="og:novel:lastest_chapter_name"]').attr('content'),
      })
    },

    async getChapters(ctx, { tocUrl }) {
      const document = await ctx.fetchPage(tocUrl, { debugType: 'chapter' })
      return extractChapters(ctx, document, {
        baseUrl,
        container: '#list-chapterAll',
        items: '#list-chapterAll dd a',
        validation: 'links',
      })
    },

    async getContent(ctx, { chapterId: url }) {
      const { response, page: document } = await ctx.requestPage(url, { debugType: 'content' })
      let contentNode = document.find('#rtext')
      if (contentNode.exists() && !contentNode.text()) {
        // parsePage 会剔除脚本，只从原响应中的已知脚本块读取数据。
        const script = response.text.match(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi)?.find(text => /getElementById\(['"]rtext['"]\)\.innerHTML\s*=\s*decodeBase64Utf8\(encoded\)/.test(text))
        const encoded = script?.match(/\bvar\s+encoded\s*=\s*(['"])(.*?)\1/)?.[2]
        if (encoded !== undefined)
          contentNode = ctx.parsePage(decodeBase64Utf8(encoded))
      }
      return readContent(ctx, document, contentNode, { sanitize: true, baseUrl: url, imageLayout: 'block' })
    },

    async getDiscoveryEntries() {
      const categories = [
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
      return [
        ...find.group('分类（全部）', categories.map((label, index) => find.list(label, `${baseUrl}/sort/${index + 1}/{{page}}/`))),
        ...find.group('分类（完结）', categories.map((label, index) => find.list(label, `${baseUrl}/quanben/sort/${index + 1}/{{page}}/`))),
      ]
    },

    async browse(ctx, { url, page: pageNumber }) {
      const finalUrl = resolvePagination(url, pageNumber)
      const document = await ctx.fetchPage(finalUrl, { debugType: 'list' })

      return parseBooks(document, ctx)
    },
  },
})
