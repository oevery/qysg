import type { Q, SourceContext } from '@oevery/qysg-source-kit'
import { bookList, createBookDetail, defineSource, extractChapters, find, readContent, resolvePagination } from '@oevery/qysg-source-kit'

const baseUrl = 'https://www.po18dd.com'
const searchUrl = `${baseUrl}/modules/article/search.php`

function checkAddress(ctx: SourceContext, url: string) {
  if (!url.startsWith(`${baseUrl}/`)) {
    ctx.notify('PO18 已更换站点，请重新搜索书名并换源，或刷新发现列表。')
    ctx.require(false, 'po18x.address')
  }
}

function detail(ctx: SourceContext, document: Q, bookUrl: string) {
  const name = document.find('#info h1').text()
  const intro = document.find('#intro').text()
  const prefix = `${name}简介：`
  return createBookDetail(ctx, {
    bookUrl,
    tocUrl: bookUrl,
    name,
    author: document.find('meta[property="og:novel:author"]').attr('content'),
    kind: document.find('meta[property="og:novel:category"]').attr('content'),
    latestChapterTitle: document.find('#info a[href*="/html/"]').text(),
    coverUrl: document.find('#fmimg img').url(baseUrl, 'src'),
    intro: intro.startsWith(prefix)
      ? intro.slice(prefix.length).trim()
      : intro,
  })
}

function matchesPage(document: Q, page: number) {
  const current = document.find('#pagelink strong').text().split('/')[0]
  return current
    ? Number(current) === page
    : page === 1
}

export default defineSource({
  name: 'PO18文学',
  id: 'po18x',
  url: baseUrl,

  operations: {
    getHelp() {
      return '默认按书名搜索，输入「作者：笔名」可按作者搜索。旧站书籍请重新搜索并换源。'
    },

    async search(ctx, { keyword, page }) {
      const author = /^作者[：:]\s*/.exec(keyword)
      const searchkey = keyword.slice(author?.[0].length ?? 0).trim()
      if (!searchkey)
        return []
      const searchtype = author ? 'author' : 'articlename'
      const document = await ctx.fetchPage(searchUrl, {
        debugType: 'list',
        ...page === 1
          ? {
              method: 'POST' as const,
              form: { searchtype, searchkey },
            }
          : {
              query: { searchkey, searchtype, page },
            },
      })

      // 唯一结果直接返回详情。站点元数据中的 /book/ 地址会返回 404。
      if (document.find('#info h1').exists()) {
        if (page !== 1)
          return []
        const address = document.find('meta[property="og:url"]').attr('content')
        const id = address.match(/\/book\/(\d+)\//)?.[1]
        ctx.require(id, 'search.book')
        return [
          detail(ctx, document, `${baseUrl}/info/${id}.html`),
        ]
      }

      ctx.require(document.find('#jieqi_page_contents').exists(), 'search.list')
      // 站点有时会回送其他关键词的缓存页或重复首页。
      if (!matchesPage(document, page) || document.find('.c_nav .hot').text() !== searchkey)
        return []
      return bookList(ctx, document, (item) => {
        const title = item.find('.c_subject a')
        const bookUrl = title.url(baseUrl)
        const fields = item.findAll('.c_tag .c_value')
        return {
          bookUrl,
          tocUrl: bookUrl,
          name: title.text(),
          author: fields[0]?.text(),
          kind: fields[1]?.text(),
          wordCount: fields[2]?.text(),
          latestChapterTitle: item.find('.c_value a').text(),
          coverUrl: item.find('.fl img').url(baseUrl, 'src'),
          intro: item.find('.c_description').text(),
        }
      }, {
        within: '#jieqi_page_contents',
        items: '.c_row',
        containerField: 'search.list',
        invalid: 'skip',
      })
    },

    async getBook(ctx, { bookUrl }) {
      checkAddress(ctx, bookUrl)
      return detail(ctx, await ctx.fetchPage(bookUrl, { debugType: 'info' }), bookUrl)
    },

    async getChapters(ctx, { tocUrl }) {
      checkAddress(ctx, tocUrl)
      const document = await ctx.fetchPage(tocUrl, { debugType: 'chapter' })
      // 最近更新与完整目录共用一个 dl，先移除倒序的更新区。
      const heading = document.findAll('#list dt').find(row => row.text().includes('全部章节列表'))?.raw
      ctx.require(heading, 'chapter.list')
      while (heading?.previousElementSibling)
        heading.previousElementSibling.remove()
      return extractChapters(ctx, document, {
        baseUrl,
        container: '#list dl',
        items: '#list dd a[rel="chapter"]',
        validation: 'named-items',
      })
    },

    async getContent(ctx, { chapterId }) {
      checkAddress(ctx, chapterId)
      const document = await ctx.fetchPage(chapterId, { debugType: 'content' })
      return readContent(ctx, document, '#content', { sanitize: true })
    },

    async getDiscoveryEntries() {
      const ranks = {
        lastupdate: '最近更新',
        postdate: '最新入库',
        weekvisit: '周点击榜',
        monthvisit: '月点击榜',
        allvisit: '总点击榜',
        weekvote: '周推荐榜',
        monthvote: '月推荐榜',
        allvote: '总推荐榜',
        goodnum: '总收藏榜',
        words: '总字数榜',
      }
      const categories = [
        '全部',
        '玄幻',
        '武侠',
        '都市',
        '历史',
        '游戏',
        '科幻未来',
        '恐怖',
        '二次',
        '古言',
        '现言',
        '幻想',
        '浪漫',
        '网络',
        '科幻',
        '鬼怪',
        'N次',
        '言情',
        '其他',
      ]
      return [
        ...find.group('排行', Object.entries(ranks).map(([key, label]) => find.list(label, `${baseUrl}/top/${key}/{{page}}.html`))),
        ...find.group('书库', categories.map((label, id) => find.list(label, `${baseUrl}/sort/${id}_0_0_lastupdate_{{page}}.html`))),
      ]
    },

    async browse(ctx, { url, page }) {
      checkAddress(ctx, url)
      const document = await ctx.fetchPage(resolvePagination(url, page), { debugType: 'list' })
      if (!matchesPage(document, page))
        return []
      if (url.includes('/top/')) {
        return bookList(ctx, document, (row) => {
          const title = row.find('.s1 a')
          const bookUrl = title.url(baseUrl)
          return {
            bookUrl,
            tocUrl: bookUrl,
            name: title.text(),
            author: row.find('.s3').text(),
            latestChapterTitle: row.find('.s2 a').text(),
            wordCount: row.find('.s4').text(),
          }
        }, {
          within: '#topcontent .right',
          items: 'li:not(.li_header)',
          containerField: 'find.list',
          invalid: 'skip',
        })
      }
      return bookList(ctx, document, (row) => {
        const title = row.find('.bookname a')
        const bookUrl = title.url(baseUrl)
        return {
          bookUrl,
          tocUrl: bookUrl,
          name: title.text(),
          author: row.find('.bookname span').text().replace(/^作者：/, '').split('|')[0].trim(),
          coverUrl: row.find('.pic img').url(baseUrl, 'src'),
          intro: row.find('.bookintro').text(),
        }
      }, {
        within: '.filterbook',
        items: 'dl',
        containerField: 'find.list',
        invalid: 'skip',
      })
    },
  },
})
