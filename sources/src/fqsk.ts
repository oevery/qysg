import type { Book, Find, Q, SourceContext } from '@oevery/qysg-source-kit'
import { bookList, contentIsFailure, createBook, defineSource, extractChapters, extractContent, findGroup, readContent, resolvePagination, resolveUrl } from '@oevery/qysg-source-kit'

const baseUrl = 'https://aabook.xyz'

function resolveTocUrl(bookUrl: string): string {
  const idMatch = bookUrl.match(/book-(\d+)\.html/i)
  if (!idMatch)
    return bookUrl
  return resolveUrl(baseUrl, `/chapterList-${idMatch[1]}.html`)
}

function parseSearchBooks(document: Q, ctx: SourceContext): Book[] {
  return bookList(ctx, document, (item) => {
    const titleLink = item.find('a.biaoti')
    const bookUrl = titleLink.url(baseUrl)

    const text = item.text()
    const kindMatch = text.match(/\[([^\]]+)\]/)
    const kind = kindMatch ? kindMatch[1].trim() : ''

    return {
      bookUrl,
      name: titleLink.text(),
      author: item.find('.zuozhe').text(),
      kind,
      tocUrl: resolveTocUrl(bookUrl),
    }
  }, { container: '.sousuojieguo ul', items: '.sousuojieguo ul li', containerField: 'search.list', invalid: 'error', itemField: 'search.book' })
}

function parseFindBooks(document: Q, ctx: SourceContext): Book[] {
  return bookList(ctx, document, (row) => {
    const titleLink = row.find('td.shuming a')
    const bookUrl = titleLink.url(baseUrl)

    return {
      bookUrl,
      name: titleLink.text(),
      author: row.find('td.author').text(),
      kind: row.find('td.fenlei').text().replaceAll('[', '').replaceAll(']', '').trim(),
      tocUrl: resolveTocUrl(bookUrl),
    }
  }, { container: '.yuepiaobang tbody', items: '.yuepiaobang tbody tr', containerField: 'find.list', invalid: 'error', itemField: 'find.book' })
}

function validateContent(ctx: SourceContext, document: Q, text: string): string {
  ctx.require(!contentIsFailure(document, text), 'content.text')
  return text
}

export default defineSource({
  name: '疯情书库',
  id: 'fqsk',
  url: baseUrl,

  testSeeds: {
    search: { key: '我的', page: 1 },
    info: `${baseUrl}/book-6580.html`,
    chapter: `${baseUrl}/chapterList-6580.html`,
    content: `${baseUrl}/read-462749.html`,
    find: `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=dushi&size=-1&isFinish=-1&updT=-1&orderBy=-1`,
  },

  operations: {
    async search(ctx, key, pageNumber) {
      const searchUrl = resolveUrl(baseUrl, `/search.html?searchword=${encodeURIComponent(key)}&page=${pageNumber}`)
      const document = await ctx.fetchPage(searchUrl, 'list')
      return parseSearchBooks(document, ctx)
    },

    async info(ctx, bookUrl) {
      const document = await ctx.fetchPage(bookUrl, 'info')

      const name = document.find('.book_name').text()
      ctx.require(name, 'book.name')
      const author = document.find('.book_title .author').text().replace(/^作者[：:]/, '').trim()

      let kind = ''
      let wordCount = ''
      document.findAll('.zuopinxinxi .xinxi_content li').forEach((row) => {
        const text = row.text()
        if (text.startsWith('作品分类'))
          kind = text.replace(/^作品分类[：:]/, '').trim()
        if (text.startsWith('总字数'))
          wordCount = text.replace(/^总字数[：:]/, '').trim()
      })

      const tocUrl = document.find('.xiaoshuomulu a').url(baseUrl) || resolveTocUrl(bookUrl)

      const book: Book = createBook({
        bookUrl,
        name,
        author,
        kind,
        coverUrl: document.find('.book_info_top_l > img').url(baseUrl, 'src'),
        intro: document.find('.jianjieneirong').text(),
        tocUrl,
        wordCount,
        latestChapterTitle: document.find('.new_zhangjie1 .dt_l a').text(),
      })

      return book
    },

    async chapter(ctx, tocUrl) {
      const document = await ctx.fetchPage(tocUrl, 'chapter')
      return extractChapters(ctx, document, { baseUrl, container: '.section_list', items: '.section_list a[href^="read-"]', validation: 'named-items' })
    },

    async content(ctx, url) {
      const { response: readRes, page: document } = await ctx.requestPage(url, { debugType: 'content' })

      // 正文页通过 _getcontent.php 动态返回内容，需先从 read 页提取 token
      const chapterId = readRes.data.match(/ajaxGetContent\("?(\d+)"?\)/)?.[1] || url.match(/read-(\d+)\.html/i)?.[1] || ''
      const token = readRes.data.match(/_getcontent\.php\?id="\+chapid\+"&v=([\w-]+)/)?.[1]

      if (chapterId && token) {
        const apiUrl = resolveUrl(baseUrl, `/_getcontent.php?id=${chapterId}&v=${encodeURIComponent(token)}`)
        const contentRes = await ctx.http.get(apiUrl, { headers: { Referer: url } })
        const contentNode = ctx.parsePage(contentRes.data)
        // 站点用透明、零尺寸且 aria-hidden 的节点夹入干扰字，正文只保留可读内容。
        for (const hidden of contentNode.findAll('[aria-hidden="true"]'))
          hidden.raw?.remove()
        const parsed = extractContent(contentNode, { sanitize: true }).replace(/^aabook_readfile\s*/i, '').trim()
        if (parsed)
          return validateContent(ctx, contentNode, parsed)
      }

      return readContent(ctx, document, '#chapter_content', { sanitize: true })
    },

    async getfinds() {
      const finds: Find[] = findGroup('分类', [
        ['穿越', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=chuanyue&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['异能', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=yineng&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['言情', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=yanqing&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['玄幻', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=xuanhuan&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['校园', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=xiaoyuan&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['仙侠', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=xianxia&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['乡土', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=xiangtu&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['武侠', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=wuxia&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['网游', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=wangyou&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['同人', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=tongren&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['女尊', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=nvzun&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['历史', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=lishi&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['惊悚', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=jingsong&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['古典', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=gudian&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['官场', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=guanchang&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['都市', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=dushi&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['单篇', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=danpian&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['耽美', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=danmei&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
        ['职场', `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=zhichang&size=-1&isFinish=-1&updT=-1&orderBy=-1`],
      ])
      return finds
    },

    async find(ctx, url, pageNumber) {
      const finalUrl = resolvePagination(url, pageNumber)
      const document = await ctx.fetchPage(finalUrl)
      return parseFindBooks(document, ctx)
    },
  },
})
