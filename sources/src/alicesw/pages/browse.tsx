import type { BrowseQuery, PageContext } from '@oevery/qysg-source-kit/ui'
import type { ApiBook } from '../books.ts'
import { withQuery } from '@oevery/qysg-source-kit'
import { BrowsePage, useSource } from '@oevery/qysg-source-kit/ui'
import { useState } from 'preact/hooks'
import { apiDefaults, categories, data, pageSize, toBook } from '../books.ts'

export const category = {
  key: 'category',
  label: '分类',
  default: '',
  options: Object.fromEntries([
    ['', '全部'],
    ...categories.map(item => [item.name, item.name]),
  ]),
}

const orders = {
  relevance: '综合排序',
  popular: '最多阅读',
  favorites: '最多收藏',
  words: '字数最多',
  latest: '最近更新',
  newest: '最新上架',
}
const orderFields: Record<string, string> = {
  relevance: 'hot',
  popular: 'view_count',
  favorites: 'favorite_count',
  words: 'word_count',
  latest: 'last_chapter_at',
  newest: 'created_at',
}

interface Books {
  books: ApiBook[]
  items: ApiBook[]
  page: number
  total: number
  total_pages: number
  max_page?: number
}

export async function loadBooks(ctx: PageContext, origin: string, query: BrowseQuery, options: {
  board?: number
  period?: string
  author?: number
} = {}) {
  const { filters, keyword, page, scope, sort = 'latest', selections } = query
  const api = ctx.http.create(apiDefaults(origin))
  const common = {
    page,
    page_size: pageSize,
    category_id: categories.find(item => item.name === filters.category)?.id,
    original: filters.original ? 1 : undefined,
    content_rating: filters.rating || undefined,
  }
  const tags = (selections.tags ?? []).map(tag => ['tag', tag] as const)
  const request = options.board
    ? api(`/operations/blocks/${options.board}/books`, {
        query: { ...common, period: options.period },
      })
    : keyword
      ? api(withQuery('/search/books', tags), {
          query: {
            ...common,
            q: keyword,
            scope: scope === 'all'
              ? undefined
              : scope,
            sort: sort === 'popular'
              ? 'view_count'
              : sort,
            is_finished: filters.status
              ? filters.status === 'completed'
              : undefined,
          },
        })
      : api(withQuery('/books', tags), {
          query: {
            ...common,
            author_id: options.author,
            status: filters.status || undefined,
            sort_by: orderFields[sort],
            sort_order: 'desc',
          },
        })
  const result = data<Books>(ctx, await request)
  const rows = keyword ? result.items : result.books
  ctx.require(Array.isArray(rows) && result.page === page, 'browse.list')
  const items = rows.map((row, index) => ({
    ...toBook(ctx, origin, row),
    rank: (page - 1) * pageSize + index + 1,
    status: row.status === 'completed' || row.is_finished
      ? '已完结'
      : row.status === 'published' || row.is_finished === false
        ? '连载中'
        : undefined,
  }))
  return {
    items,
    total: result.total,
    hasMore: page < Math.min(result.total_pages, result.max_page ?? Infinity),
  }
}

export function Browse({ origin }: { origin: string }) {
  const ctx = useSource()
  const [tags, setTags] = useState<Record<string, string>>()
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  async function loadTags() {
    if (tags || loading)
      return
    setLoading(true)
    setFailed(false)
    try {
      const api = ctx.http.create(apiDefaults(origin))
      const rows = data<{ name: string }[]>(ctx, await api('/tags', {
        query: { limit: 60 },
      }))
      setTags(Object.fromEntries(rows.map(tag => [tag.name, tag.name])))
    }
    catch {
      setFailed(true)
    }
    finally {
      setLoading(false)
    }
  }
  return (
    <BrowsePage
      title="全部作品"
      search={{
        mode: 'combined',
        history: true,
        scopes: {
          all: '全部',
          title: '书名',
          author: '作者',
          tag: '标签 · 全部匹配',
          tag_any: '标签 · 任意匹配',
        },
        authorScope: 'author',
        placeholder: '搜索作品、作者或标签',
      }}
      filters={[
        category,
        {
          key: 'status',
          label: '状态',
          options: { '': '全部', 'published': '连载中', 'completed': '已完结' },
        },
        {
          key: 'original',
          label: '来源',
          options: { '': '全部', 'original': '原创' },
        },
        {
          key: 'rating',
          label: '分级',
          options: {
            '': '全部',
            'general': '一般',
            'r18': 'R-18',
            'r18g': 'R-18G',
          },
        },
        {
          key: 'tags',
          label: '标签',
          multiple: true,
          options: tags ?? {},
          loading,
          retry: failed ? loadTags : undefined,
        },
      ]}
      onFilterOpen={loadTags}
      sort={{ label: '排序', options: orders }}
      load={(ctx, query) => loadBooks(ctx, origin, query)}
    />
  )
}
