import type { Book, Q, SourceContext } from '@oevery/qysg-source-kit'
import { bookList, contentIsFailure, createBookDetail, defineSource, extractChapters, extractContent, find, readContent, resolvePagination, resolveUrl } from '@oevery/qysg-source-kit'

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
    const kind = kindMatch
      ? kindMatch[1].trim()
      : ''

    return {
      bookUrl,
      name: titleLink.text(),
      author: item.find('.zuozhe').text(),
      kind,
      tocUrl: resolveTocUrl(bookUrl),
    }
  }, {
    container: '.sousuojieguo ul',
    items: '.sousuojieguo ul li',
    containerField: 'search.list',
    invalid: 'error',
    itemField: 'search.book',
  })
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
  }, {
    container: '.yuepiaobang tbody',
    items: '.yuepiaobang tbody tr',
    containerField: 'find.list',
    invalid: 'error',
    itemField: 'find.book',
  })
}

function validateContent(ctx: SourceContext, document: Q, text: string): string {
  ctx.require(!contentIsFailure(document, text), 'content.text')
  return text
}

export default defineSource({
  name: '疯情书库',
  id: 'fqsk',
  url: baseUrl,

  operations: {
    async search(ctx, { keyword: key, page: pageNumber }) {
      const document = await ctx.fetchPage(resolveUrl(baseUrl, '/search.html'), {
        debugType: 'list',
        query: { searchword: key, page: pageNumber },
      })
      return parseSearchBooks(document, ctx)
    },

    async getBook(ctx, { bookUrl }) {
      const document = await ctx.fetchPage(bookUrl, { debugType: 'info' })

      const name = document.find('.book_name').text()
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

      return createBookDetail(ctx, {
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
    },

    async getChapters(ctx, { tocUrl }) {
      const document = await ctx.fetchPage(tocUrl, { debugType: 'chapter' })
      return extractChapters(ctx, document, {
        baseUrl,
        container: '.section_list',
        items: '.section_list a[href^="read-"]',
        validation: 'named-items',
      })
    },

    async getContent(ctx, { chapterId: url }) {
      const { response: readRes, page: document } = await ctx.requestPage(url, { debugType: 'content' })

      // 正文页通过 _getcontent.php 动态返回内容，需先从 read 页提取 token
      const chapterId = readRes.text.match(/ajaxGetContent\("?(\d+)"?\)/)?.[1] || url.match(/read-(\d+)\.html/i)?.[1] || ''
      const token = readRes.text.match(/_getcontent\.php\?id="\+chapid\+"&v=([\w-]+)/)?.[1]

      if (chapterId && token) {
        const contentNode = await ctx.fetchPage(resolveUrl(baseUrl, '/_getcontent.php'), {
          query: { id: chapterId, v: token },
          headers: { Referer: url },
        })
        // 站点用透明、零尺寸且 aria-hidden 的节点夹入干扰字，正文只保留可读内容。
        for (const hidden of contentNode.findAll('[aria-hidden="true"]'))
          hidden.raw?.remove()
        const parsed = extractContent(contentNode, { sanitize: true, baseUrl: url, imageLayout: 'block' }).replace(/^aabook_readfile\s*/i, '').trim()
        if (parsed)
          return validateContent(ctx, contentNode, parsed)
      }

      return readContent(ctx, document, '#chapter_content', { sanitize: true, baseUrl: url, imageLayout: 'block' })
    },

    async getDiscoveryEntries() {
      const categories = {
        chuanyue: '穿越',
        yineng: '异能',
        yanqing: '言情',
        xuanhuan: '玄幻',
        xiaoyuan: '校园',
        xianxia: '仙侠',
        xiangtu: '乡土',
        wuxia: '武侠',
        wangyou: '网游',
        tongren: '同人',
        nvzun: '女尊',
        lishi: '历史',
        jingsong: '惊悚',
        gudian: '古典',
        guanchang: '官场',
        dushi: '都市',
        danpian: '单篇',
        danmei: '耽美',
        zhichang: '职场',
      }
      return find.group('分类', Object.entries(categories).map(([id, label]) =>
        find.list(label, `${baseUrl}/category.html?pageNum={{page}}&pageSize=30&catId=${id}&size=-1&isFinish=-1&updT=-1&orderBy=-1`)))
    },

    async browse(ctx, { url, page: pageNumber }) {
      const finalUrl = resolvePagination(url, pageNumber)
      const document = await ctx.fetchPage(finalUrl)
      return parseFindBooks(document, ctx)
    },
  },
})
