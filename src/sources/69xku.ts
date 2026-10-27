import type { q } from '#src/core/html'
import type { Book, Find } from '#src/core/source'
import { EncodingError } from '#src/core/encoding'
import { contentIsFailure, extractChapters, extractContent, resolvePagination, resolveUrl } from '#src/core/parsing'
import { defineSource } from '#src/core/source'

const baseUrl = 'https://www.69xku.com'

/** 站点正文脚本中的固定数据格式；不依赖 atob、Node 或原生 handler。 */
function decodeChapter(encoded: string): string {
  if (!encoded || !/^(?:[a-z0-9+/]{4})*(?:[a-z0-9+/]{2}==|[a-z0-9+/]{3}=)?$/i.test(encoded))
    throw new EncodingError()
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const bytes = new Uint8Array(encoded.length / 4 * 3 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0))
  let offset = 0
  for (let i = 0; i < encoded.length; i += 4) {
    let bits = 0
    for (let j = 0; j < 4; j++)
      bits = (bits << 6) | (encoded[i + j] === '=' ? 0 : alphabet.indexOf(encoded[i + j]))
    for (const shift of [16, 8, 0]) {
      if (offset < bytes.length)
        bytes[offset++] = (bits >> shift) & 0xFF
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  }
  catch { throw new EncodingError() }
}

function parseBooks($container: ReturnType<typeof q>): Book[] {
  const books: Book[] = []
  $container.findAll('.bookbox').forEach(($item) => {
    const $titleLink = $item.find('.bookname a')
    const name = $titleLink.text()
    const bookUrl = resolveUrl(baseUrl, $titleLink.attr('href'))
    if (!name || !bookUrl)
      return
    books.push({
      bookUrl,
      name,
      author: $item.find('.author').text().replace(/作者：/, ''),
      kind: '',
      coverUrl: '',
      intro: '',
      tocUrl: bookUrl,
      wordCount: '',
      type: '0',
      latestChapterTitle: $item.find('.cat a').text(),
    })
  })
  return books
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
    async search(ctx, key, page) {
      if (page > 1)
        return []

      const searchUrl = resolveUrl(baseUrl, '/search/')
      const contentType = 'application/x-www-form-urlencoded'
      const body = `searchkey=${encodeURIComponent(key)}&action=login&submit=`
      const res = await ctx.http.post(searchUrl, {
        headers: { 'Content-Type': contentType },
        body,
      })
      const $tempContainer = ctx.parsePage(res.data, 0)

      if ($tempContainer.text().includes('搜索间隔')) {
        ctx.notify('搜索间隔: 30 秒，请稍后再试')
        ctx.require(false, 'search.rate')
      }

      ctx.require($tempContainer.find('.content').raw, 'books.list')
      return parseBooks($tempContainer)
    },

    async info(ctx, bookUrl) {
      const $tempContainer = await ctx.fetchPage(bookUrl, 1)

      const book: Book = {
        bookUrl,
        name: $tempContainer.find('meta[property="og:novel:book_name"]').attr('content'),
        author: $tempContainer.find('meta[property="og:novel:author"]').attr('content'),
        kind: $tempContainer.find('meta[property="og:novel:category"]').attr('content'),
        coverUrl: $tempContainer.find('.bookcover .thumbnail').attr('src'),
        intro: $tempContainer.find('.bookinfo .bookintro').text(),
        tocUrl: bookUrl,
        wordCount: '',
        type: '0',
        latestChapterTitle: $tempContainer.find('meta[property="og:novel:lastest_chapter_name"]').attr('content'),
      }

      ctx.require(book.name && book.tocUrl, 'book.name')
      return book
    },

    async chapter(ctx, tocUrl) {
      const $tempContainer = await ctx.fetchPage(tocUrl, 2)
      const $chapterItems = $tempContainer.findAll('#list-chapterAll dd a')
      ctx.require($tempContainer.find('#list-chapterAll').raw && $chapterItems.length, 'chapter.list')
      return extractChapters(baseUrl, $chapterItems)
    },

    async content(ctx, url) {
      const response = await ctx.http.get(url)
      const $tempContainer = ctx.parsePage(response.data, 3)
      let $content = $tempContainer.find('#rtext')
      if ($content.raw && !$content.text().trim()) {
        // parsePage 会剔除脚本，只从原响应中的已知脚本块读取数据。
        const script = response.data.match(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi)?.find(text => /getElementById\(['"]rtext['"]\)\.innerHTML\s*=\s*decodeBase64Utf8\(encoded\)/.test(text))
        const encoded = script?.match(/\bvar\s+encoded\s*=\s*(['"])(.*?)\1/)?.[2]
        if (encoded !== undefined)
          $content = ctx.parsePage(decodeChapter(encoded))
      }
      const content = extractContent($content, { sanitize: true })
      ctx.require(!contentIsFailure($tempContainer, content), 'content.text')
      return content
    },

    async getfinds() {
      const kinds: Find[] = [
        { title: '分类（全部）', url: '' },
        { title: '玄幻奇幻', url: `${baseUrl}/sort/1/{{page}}/`, type: 0 },
        { title: '武侠仙侠', url: `${baseUrl}/sort/2/{{page}}/`, type: 0 },
        { title: '都市青春', url: `${baseUrl}/sort/3/{{page}}/`, type: 0 },
        { title: '科幻悬疑', url: `${baseUrl}/sort/4/{{page}}/`, type: 0 },
        { title: '穿越历史', url: `${baseUrl}/sort/5/{{page}}/`, type: 0 },
        { title: '耽美纯情', url: `${baseUrl}/sort/6/{{page}}/`, type: 0 },
        { title: '游戏竞技', url: `${baseUrl}/sort/7/{{page}}/`, type: 0 },
        { title: '精品其他', url: `${baseUrl}/sort/8/{{page}}/`, type: 0 },
        { title: '午夜', url: `${baseUrl}/sort/9/{{page}}/`, type: 0 },
      ]

      const kindsWanJie: Find[] = [
        { title: '分类（完结）', url: '' },
        { title: '玄幻奇幻', url: `${baseUrl}/quanben/sort/1/{{page}}/`, type: 0 },
        { title: '武侠仙侠', url: `${baseUrl}/quanben/sort/2/{{page}}/`, type: 0 },
        { title: '都市青春', url: `${baseUrl}/quanben/sort/3/{{page}}/`, type: 0 },
        { title: '科幻悬疑', url: `${baseUrl}/quanben/sort/4/{{page}}/`, type: 0 },
        { title: '穿越历史', url: `${baseUrl}/quanben/sort/5/{{page}}/`, type: 0 },
        { title: '耽美纯情', url: `${baseUrl}/quanben/sort/6/{{page}}/`, type: 0 },
        { title: '游戏竞技', url: `${baseUrl}/quanben/sort/7/{{page}}/`, type: 0 },
        { title: '精品其他', url: `${baseUrl}/quanben/sort/8/{{page}}/`, type: 0 },
        { title: '午夜', url: `${baseUrl}/quanben/sort/9/{{page}}/`, type: 0 },
      ]

      const finds = [...kinds, ...kindsWanJie]
      return finds
    },

    async find(ctx, url, page) {
      const finalUrl = resolvePagination(url, page)
      const $tempContainer = await ctx.fetchPage(finalUrl, 0)

      ctx.require($tempContainer.find('.content').raw, 'books.list')
      return parseBooks($tempContainer)
    },
  },
})
