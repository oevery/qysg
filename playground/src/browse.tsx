import type { BrowseOptions, SearchOptions } from '@oevery/qysg-source-kit/ui'
import { BrowsePage, useSource } from '@oevery/qysg-source-kit/ui'
import { books, categories, trace } from '../data.ts'

export default function Browse() {
  const { input: data, cache } = useSource()
  const { screen: input = 'combined', layout, history } = (data ?? {}) as { screen?: string, layout?: string, history?: string }
  let queue = Promise.resolve()
  function log(message: string) {
    queue = queue.then(() => trace(cache, '页', message)).catch(() => {})
  }
  let fail = input === 'retry'
  const mode: SearchOptions['mode'] = input === 'partial'
    ? ['category', 'sort']
    : input === 'independent'
      ? 'independent'
      : 'combined'
  const search: SearchOptions = {
    scopes: { title: '书名', author: '作者' },
    authorScope: 'author',
    placeholder: '试试「云海」',
    history: history !== '关闭',
    mode,
    only: input === 'search',
  }
  const only = input === 'search'
  const labels: Record<string, string> = {
    combined: '找书',
    independent: '独立搜索',
    partial: '部分组合',
    browse: '分类浏览',
    search: '搜索作品',
    retry: '翻页重试',
  }
  const options: BrowseOptions = {
    title: labels[input],
    search: input === 'browse'
      ? undefined
      : search,
    filters: only
      ? []
      : [
          {
            key: 'category',
            label: '分类',
            options: {
              all: '全部',
              ...Object.fromEntries(categories.map(name => [name, name])),
            },
          },
          {
            key: 'words',
            label: '字数',
            options: {
              all: '不限',
              short: '50 万以下',
              middle: '50–100 万',
              long: '100 万以上',
            },
          },
          {
            key: 'status',
            label: '状态',
            options: { all: '不限', serial: '连载中', done: '已完本' },
          },
        ],
    sort: only
      ? undefined
      : {
          label: '排序',
          options: { updated: '最近更新', words: '字数最多', new: '最新入库' },
        },
    layout: layout === '网格'
      ? 'grid'
      : 'list',
    async load(_ctx, { keyword, scope, filters, sort, page }) {
      log(`${scope} P${page} ${sort ?? ''} ${Object.values(filters).join('/')}`)
      await new Promise(resolve => setTimeout(resolve, input === 'retry'
        ? 800
        : 350))
      if (fail && page === 2) {
        fail = false
        log('模拟 P2 失败')
        throw new Error('retry')
      }
      const { category, words, status } = filters
      const list = books.filter((book) => {
        const count = Number(book.wordCount)
        return (scope === 'author'
          ? book.author
          : book.name).includes(keyword)
        && (!category || category === 'all' || book.kind === category)
        && (!status || status === 'all' || book.status === (status === 'done'
          ? '已完本'
          : '连载中'))
        && (!words || words === 'all' || (words === 'short'
          ? count < 500000
          : words === 'long'
            ? count >= 1000000
            : count >= 500000 && count < 1000000))
      })
      if (sort === 'words')
        list.sort((a, b) => Number(b.wordCount) - Number(a.wordCount))
      if (sort === 'new')
        list.reverse()
      log(`P${page} 匹配 ${list.length} 本`)
      // 后续页故意重叠一本，验证按 bookUrl 去重。
      return {
        items: list.slice(Math.max(0, (page - 1) * 8 - 1), page * 8),
        hasMore: list.length > page * 8,
      }
    },
    async open(ctx, url) {
      log(`打开书籍 ${url.split('/').pop()}`)
      try {
        await ctx.app.openBook(url)
        log('原生调用返回')
      }
      catch (error) {
        log('原生调用失败')
        throw error
      }
    },
  }
  return <BrowsePage {...options} />
}
