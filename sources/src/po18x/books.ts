import type { Book, PageQuery, Q, SourceContext } from '@oevery/qysg-source-kit'
import { action, bookIntro, bookList, createBookDetail, resolvePagination } from '@oevery/qysg-source-kit'

type Context = Pick<SourceContext, 'fetchPage' | 'require'>
const empty = { items: [], hasMore: false }

function result(document: Q, page: number, items: Book[]) {
  const pages = Number(document.find('#pagelink strong').text().split('/')[1])
  return { items, hasMore: items.length > 0 && page < pages }
}

export const baseUrl = 'https://www.po18dd.com'
const searchUrl = `${baseUrl}/modules/article/search.php`

export const ranks = {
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
export const categories = [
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

function bookFields(document: Q, bookUrl: string) {
  const name = document.find('#info h1').text()
  const intro = document.find('#intro').text()
  const prefix = `${name}简介：`
  return {
    bookUrl,
    tocUrl: bookUrl,
    name,
    author: document.find('meta[property="og:novel:author"]').attr('content').trim(),
    kind: document.find('meta[property="og:novel:category"]').attr('content'),
    latestChapterTitle: document.find('#info a[href*="/html/"]').text(),
    coverUrl: document.find('#fmimg img').url(baseUrl, 'src'),
    intro: intro.startsWith(prefix)
      ? intro.slice(prefix.length).trim()
      : intro,
  }
}

export const chapterItems = 'dd a[rel="chapter"][href]:not([href=""])'

export function prepareChapterList(document: PageQuery) {
  // 由标题定位完整目录。若最近更新也在这个 dl 内，移除标题前倒序排列的更新区。
  const heading = document.findAll('#list dl dt').find(row => row.text().includes('全部章节列表'))
  if (!heading)
    return
  while (heading.raw?.previousElementSibling)
    heading.raw.previousElementSibling.remove()
  return heading.closest('dl')
}

export function detail(ctx: Context, document: PageQuery, bookUrl: string) {
  const book = bookFields(document, bookUrl)
  const categoryUrl = document.find('.con_top a[href*="/sort/"]').url(baseUrl)
  const chapterCount = prepareChapterList(document)?.findAll(chapterItems).length
  return createBookDetail(ctx, {
    ...book,
    intro: bookIntro({
      summary: book.intro,
      fields: [
        { label: '作者', value: book.author },
        { label: '分类', value: book.kind, url: categoryUrl },
        {
          label: '状态',
          value: document.find('meta[property="og:novel:status"]').attr('content'),
        },
      ],
      updatedAt: document.find('meta[property="og:novel:update_time"]').attr('content'),
      chapterCount,
      // 站点的 GET 搜索可能返回其他关键词的缓存页，作者作品复用找书页的 POST 搜索。
      actions: book.author
        ? [
            {
              label: '作者作品',
              action: action('author', book.author),
            },
          ]
        : [],
    }),
  })
}

function matchesPage(document: Q, page: number) {
  const current = document.find('#pagelink strong').text().split('/')[0]
  return current
    ? Number(current) === page
    : page === 1
}

export async function searchBooks(ctx: Context, searchkey: string, searchtype: string, page: number) {
  if (!searchkey)
    return empty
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
      return empty
    const address = document.find('meta[property="og:url"]').attr('content')
    const id = address.match(/\/book\/(\d+)\//)?.[1]
    ctx.require(id, 'search.book')
    return {
      hasMore: false,
      items: [
        createBookDetail(ctx, bookFields(document, `${baseUrl}/info/${id}.html`)),
      ],
    }
  }

  ctx.require(document.find('#jieqi_page_contents').exists(), 'search.list')
  // 站点有时会回送其他关键词的缓存页或重复首页。
  if (!matchesPage(document, page) || document.find('.c_nav .hot').text() !== searchkey)
    return empty
  const items = bookList(ctx, document, (item) => {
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
  return result(document, page, items)
}

export async function browseBooks(ctx: Context, url: string, page: number) {
  const document = await ctx.fetchPage(resolvePagination(url, page), { debugType: 'list' })
  if (!matchesPage(document, page))
    return empty
  if (url.includes('/top/')) {
    const items = bookList(ctx, document, (row) => {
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
    return result(document, page, items)
  }
  const items = bookList(ctx, document, (row) => {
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
  return result(document, page, items)
}
