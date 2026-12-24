import { BrowsePage, useSource } from '@oevery/qysg-source-kit/ui'
import { baseUrl, browseBooks, categories, ranks, searchBooks } from '../books.ts'

const words = [
  '不限',
  '30 万以下',
  '30–50 万',
  '50–100 万',
  '100–200 万',
  '200 万以上',
]

export default function Browse() {
  const { input } = useSource()
  if (typeof input === 'string' && input.trim()) {
    return (
      <BrowsePage
        title={input}
        load={(ctx, { page }) => searchBooks(ctx, input, 'author', page)}
      />
    )
  }
  return (
    <BrowsePage
      title="PO18 文学"
      search={{
        mode: 'independent',
        scopes: { articlename: '书名', author: '作者' },
        authorScope: 'author',
        history: true,
      }}
      filters={[
        {
          key: 'category',
          label: '分类',
          options: Object.fromEntries(categories.entries()),
        },
        {
          key: 'words',
          label: '字数',
          options: Object.fromEntries(words.entries()),
        },
      ]}
      sort={{ label: '排序', options: ranks }}
      load={(ctx, { keyword, page, scope, filters, sort }) => {
        if (keyword)
          return searchBooks(ctx, keyword, scope, page)
        const path = `${filters.category}_${filters.words}_0_${sort}_${page}.html`
        return browseBooks(ctx, `${baseUrl}/sort/${path}`, page)
      }}
    />
  )
}
