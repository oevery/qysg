import { withQuery } from '@oevery/qysg-source-kit'
import { BrowsePage } from '@oevery/qysg-source-kit/ui'
import { browseBooks, categories, searchBooks } from '../books.ts'

// 数值键加前缀保留选项顺序，让站点的 -1（不限）排在首位。
function numericOptions(entries: [number, string][]) {
  return Object.fromEntries(entries.map(([value, label]) => [`v${value}`, label]))
}

const sizes = numericOptions([
  [-1, '不限'],
  [30, '30 万以下'],
  [50, '30–50 万'],
  [100, '50–100 万'],
  [200, '100–200 万'],
  [999, '200 万以上'],
])
const states = numericOptions([
  [-1, '不限'],
  [0, '连载中'],
  [1, '已完结'],
])
const updates = numericOptions([
  [-1, '不限'],
  [3, '三日内'],
  [7, '七日内'],
  [15, '半月内'],
  [30, '一月内'],
  [90, '三月内'],
])

export function Browse({ origin, category }: { origin: string, category?: string }) {
  return (
    <BrowsePage
      search={{
        mode: ['sort'],
        scopes: { all: '书名或作者' },
        placeholder: '搜索书名或作者',
        history: true,
      }}
      initialValues={category
        ? { catId: category }
        : undefined}
      filters={[
        { key: 'catId', label: '分类', options: categories },
        { key: 'size', label: '字数', options: sizes },
        { key: 'isFinish', label: '状态', options: states },
        { key: 'updT', label: '更新时间', options: updates },
      ]}
      sort={{
        label: '排序',
        options: {
          '-1': '综合',
          'wordcount': '字数',
          'click': '点击',
          'update': '更新',
          'public': '发布',
        },
        default: 'update',
      }}
      load={(ctx, { keyword, page, filters, sort }) => {
        if (keyword)
          return searchBooks(ctx, origin, keyword, page, sort)
        const url = withQuery(`${origin}/category.html`, {
          pageNum: page,
          pageSize: 30,
          catId: filters.catId,
          size: filters.size.slice(1),
          isFinish: filters.isFinish.slice(1),
          updT: filters.updT.slice(1),
          orderBy: sort ?? 'update',
        })
        return browseBooks(ctx, origin, url, page)
      }}
    />
  )
}
