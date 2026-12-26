import type { PageQuery, Q, SourceContext } from '@oevery/qysg-source-kit'
import { bookList, createBook, formatDateTime } from '@oevery/qysg-source-kit'
import { baseUrl } from './routes.ts'

type Context = Pick<SourceContext, 'fetchPage' | 'require'>
export const categories: Record<string, string> = {
  '-1': '全部',
  'chuanyue': '穿越',
  'yanqing': '言情',
  'xuanhuan': '玄幻',
  'xiaoyuan': '校园',
  'xianxia': '仙侠',
  'xiangtu': '乡土',
  'wuxia': '武侠',
  'wangyou': '网游',
  'tongren': '同人',
  'nvzun': '女尊',
  'lishi': '历史',
  'jingsong': '惊悚',
  'gudian': '古典',
  'guanchang': '官场',
  'dushi': '都市',
  'danpian': '单篇',
  'danmei': '耽美',
  'yineng': '异能',
}

const searchOrder: Record<string, number> = {
  wordcount: 9,
  click: 17,
  update: 3,
  public: 4,
}
const empty = { items: [], hasMore: false }

export function bookLinks(origin: string, id: string) {
  return {
    bookUrl: `${baseUrl}/book-${id}.html`,
    tocUrl: `${baseUrl}/chapterList-${id}.html`,
    coverUrl: `${origin}/img-${id}.jpg`,
  }
}

function bookId(link: Q) {
  return link.attr('href').match(/(?:^|\/)book-(\d+)\.html$/)?.[1]
}

function title(ctx: Context, origin: string, link: Q) {
  const id = bookId(link)
  ctx.require(id, 'book.link')
  return {
    name: link.text(),
    ...bookLinks(origin, id!),
  }
}

// 两个接口越界都会返回第一页，单页结果可能没有分页栏。
function matchesPage(document: Q, selector: string, page: number) {
  return Number(document.find(selector).text() || '1') === page
}

export async function searchBooks(ctx: Context, origin: string, keyword: string, page: number, order = '-1') {
  if (!keyword.trim())
    return empty
  const ob = searchOrder[order]
  const document = await ctx.fetchPage(`${origin}/search.html`, {
    debugType: 'list',
    query: {
      searchword: keyword,
      page,
      ...ob
        ? { ob }
        : {},
    },
  })
  ctx.require(document.find('.sousuojieguo ul').exists(), 'search.list')
  if (!matchesPage(document, 'a.pageBtn:not([href])', page))
    return empty
  const total = document.find('.sousuojieguo_title span').text()
  const items = bookList(ctx, document, row => ({
    ...title(ctx, origin, row.find('a.biaoti')),
    author: row.find('.zuozhe').text(),
    kind: row.text().match(/\[([^\]]+)\]/)?.[1].trim() ?? '',
    status: row.find('cite').text().replace(/小说$/, ''),
  }), {
    within: '.sousuojieguo ul',
    items: 'li',
    containerField: 'search.list',
    invalid: 'error',
    itemField: 'search.book',
  })
  return {
    items,
    total: total
      ? Number(total)
      : undefined,
    hasMore: items.length > 0 && document.find(`a.pageBtn[href*="page=${page + 1}&"]`).exists(),
  }
}

function tableBooks(ctx: Context, origin: string, document: Q) {
  // 检索表的最后一列随排序切换，榜单的字数则在倒数第二列。
  const last = document.find('.yuepiaobang th.update').text()
  const words = document.find('.yuepiaobang th.yuepiao').text() === '字数'
  return bookList(ctx, document, (row) => {
    const value = row.find('td.update').text()
    const date = formatDateTime(value)
    const dateLabel = last === '文章发布日期'
      ? '发布'
      : '更新'
    let intro = date
      ? `${dateLabel}于 ${date}`
      : ''
    if (last === '总访问数')
      intro = `${value} 次访问`
    let wordCount = last === '文章总字数'
      ? value
      : ''
    if (words)
      wordCount = row.find('td.yuepiao').text()
    return {
      ...title(ctx, origin, row.find('td.shuming a')),
      author: row.find('td.author').text(),
      kind: row.find('td.fenlei').text().replaceAll('[', '').replaceAll(']', '').trim(),
      wordCount,
      intro,
    }
  }, {
    within: '.yuepiaobang tbody',
    items: 'tr',
    containerField: 'find.list',
    invalid: 'error',
    itemField: 'find.book',
  })
}

export async function browseBooks(ctx: Context, origin: string, url: string, page: number) {
  const document = await ctx.fetchPage(url, { debugType: 'list' })
  ctx.require(document.find('.yuepiaobang tbody').exists(), 'find.list')
  if (!matchesPage(document, 'a.on', page))
    return empty
  const items = tableBooks(ctx, origin, document)
  return { items, hasMore: items.length > 0 && document.find(`a[title="第${page + 1}页"], a[title="下一页"]`).exists() }
}

function clickSummary(ctx: Context, origin: string, document: PageQuery, period: string) {
  const head = document.findAll('.bang_name').find(node => node.text() === '点击榜')
  const tab = head?.closest('.list').findAll('.bang_btn_li').find(node => node.find('.btn').text() === period)
  ctx.require(tab, 'ranking.period')
  return bookList(ctx, tab!, (row) => {
    const info = row.find('.li_txt p').text()
    return {
      ...title(ctx, origin, row.find('.li_title a')),
      author: info.match(/作者：(.*?)类型：/)?.[1].trim(),
      kind: info.match(/类型：(.*?)状态：/)?.[1].trim(),
      status: info.split('状态：')[1]?.trim(),
    }
  }, {
    within: 'ul.bang',
    items: 'li',
    containerField: 'ranking.list',
    invalid: 'error',
    itemField: 'ranking.book',
  })
}

export async function rankings(ctx: Context, origin: string, board: string, period?: string) {
  // 完整榜单的周期接口失效，周月榜由总览页直接给出。
  const summary = board === 'click' && (period === 'week' || period === 'month')
  const document = await ctx.fetchPage(summary
    ? `${origin}/toplist.html`
    : `${origin}/ranking.php?t=${board}`)
  const books = summary
    ? clickSummary(ctx, origin, document, period === 'week'
        ? '周'
        : '月')
    : tableBooks(ctx, origin, document)
  return { items: books, hasMore: false }
}

const relatedSelectors = {
  author: '.zztj_list li a[href*="book-"]',
  recommendations: '.tlzp_list li a[href*="book-"]',
}
export type RelatedKind = keyof typeof relatedSelectors

export function readAuthor(document: Q) {
  return document.find('.book_title .author').text().replace(/^作者[：:]\s*/, '')
}

export function hasRelated(document: Q, kind: RelatedKind) {
  return document.findAll(relatedSelectors[kind]).some(link => bookId(link) && link.text())
}

export async function relatedBooks(ctx: Context, origin: string, kind: RelatedKind, id: string) {
  const document = await ctx.fetchPage(`${origin}/book-${id}.html`)
  ctx.require(document.find('.book_name').text(), 'book.name')
  const author = readAuthor(document)
  const items = []
  for (const link of document.findAll(relatedSelectors[kind])) {
    const number = bookId(link)
    const name = link.text()
    if (!number || !name)
      continue
    items.push(createBook({
      ...bookLinks(origin, number),
      name,
      author: kind === 'author'
        ? author
        : link.closest('li').find('.tlzp_r p').text().replace(/^作者[：:]\s*/, ''),
    }))
  }
  return { items, hasMore: false }
}
