import type { Book, Q, SourceContext } from '@oevery/qysg-source-kit'
import { bookList, createBookDetail, defineSource, extractChapters, extractContent, find, readContent, requireContent, resolvePagination, resolveUrl } from '@oevery/qysg-source-kit'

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
        // 页面有多个列表，完整目录在后一个列表，按全页选择器收集。
        container: '.section_list',
        items: '.section_list a[href^="read-"]',
        validation: 'named-items',
      })
    },

    async getContent(ctx, { chapterId: url }) {
      const entry = await ctx.requestPage(url, { debugType: 'content' })
      const { text } = entry.response

      // 正文页通过 _getcontent.php 动态返回内容，需先从 read 页提取 token
      const chapterId = text.match(/ajaxGetContent\("?(\d+)"?\)/)?.[1] || url.match(/read-(\d+)\.html/i)?.[1] || ''
      const token = text.match(/_getcontent\.php\?id="\+chapid\+"&v=([\w-]+)/)?.[1]

      if (chapterId && token) {
        const contentNode = await ctx.fetchPage(resolveUrl(baseUrl, '/_getcontent.php'), {
          query: { id: chapterId, v: token },
          headers: { Referer: url },
        })
        // 这个动态片段只用一次，提取和去前缀后的提示校验共用清理后的节点。
        for (const hidden of contentNode.findAll('[aria-hidden="true"]'))
          hidden.raw?.remove()
        const parsed = extractContent(contentNode, {
          filter: { adText: true },
          baseUrl: url,
          imageLayout: 'block',
        }).replace(/^aabook_readfile\s*/i, '').trim()
        if (parsed)
          return requireContent(ctx, contentNode, parsed)
      }

      return readContent(ctx, entry.page, '#chapter_content', {
        filter: { adText: true },
        baseUrl: url,
        imageLayout: 'block',
      })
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
