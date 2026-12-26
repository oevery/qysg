import { BookCard, BookList, BrowsePage, Drilldown, PagedList, PageHeader, Segmented, Tabs, useSource } from '@oevery/qysg-source-kit/ui'
import { useState } from 'preact/hooks'
import { authorBooks, baseUrl, browseBooks, categories, recommendations, searchBooks } from '../books.ts'

type Home = Awaited<ReturnType<typeof recommendations>>
const sections = {
  featured: '大神小说',
  hot: '热门',
  groups: '分类推荐',
  updated: '最近更新',
  latest: '最新上架',
}

function Featured({ onAuthor }: { onAuthor: (name: string) => void }) {
  const ctx = useSource()
  const [section, setSection] = useState<keyof Home>('featured')
  const [category, setCategory] = useState('0')
  return (
    <PagedList<Home>
      load={async () => ({
        items: [await recommendations(ctx)],
        hasMore: false,
      })}
      itemKey={() => 'home'}
      renderHeader={({ refresh, loading }) => (
        <PageHeader onRefresh={refresh} loading={loading}>
          <Segmented label="精选" options={sections} value={section} onChange={key => setSection(key as keyof Home)} />
        </PageHeader>
      )}
      renderItem={home => (
        <>
          {section === 'groups' && (
            <Segmented
              label="分类推荐"
              options={Object.fromEntries(home.groups.map((group, index) => [index, group.name]))}
              value={category}
              onChange={setCategory}
            />
          )}
          <BookList
            books={section === 'groups'
              ? home.groups[Number(category)]?.items ?? []
              : home[section]}
            onAuthor={onAuthor}
          />
        </>
      )}
    />
  )
}

function Author({ name }: { name: string }) {
  return <BrowsePage title={name} load={ctx => authorBooks(ctx, name)} />
}

function Browse({ category, onAuthor }: { category?: string, onAuthor: (name: string) => void }) {
  return (
    <BrowsePage
      search={{
        mode: 'independent',
        scopes: { all: '书名或作者' },
        placeholder: '搜索书名或作者',
        history: true,
      }}
      initialValues={category
        ? { category }
        : undefined}
      filters={[
        {
          key: 'category',
          label: '分类',
          options: Object.fromEntries(categories.entries()),
        },
        {
          key: 'status',
          label: '状态',
          options: { all: '全部', finished: '已完本' },
        },
      ]}
      card={(book, actions) => <BookCard book={book} {...actions} onAuthor={onAuthor} />}
      load={(ctx, { keyword, filters, page }) => {
        if (keyword)
          return searchBooks(ctx, keyword, page)
        const prefix = filters.status === 'finished'
          ? '/quanben'
          : ''
        const group = filters.category === '0'
          ? ''
          : `${filters.category}/`
        return browseBooks(ctx, `${baseUrl + prefix}/sort/${group}{{page}}/`, page)
      }}
    />
  )
}

export default function Discover() {
  const { input } = useSource()
  const options = input as { tab?: string, category?: string, author?: string } | null
  if (options?.author)
    return <Author name={options.author} />
  return (
    <Drilldown<string> detail={name => <Author name={name} />}>
      {open => (
        <Tabs
          initial={options?.tab ?? 'browse'}
          restoreScroll
          items={[
            { id: 'featured', label: '精选', content: <Featured onAuthor={open} /> },
            { id: 'browse', label: '找书', content: <Browse category={options?.category} onAuthor={open} /> },
          ]}
        />
      )}
    </Drilldown>
  )
}
