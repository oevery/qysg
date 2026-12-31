import type { ComponentChildren } from 'preact'
import type { PageContext } from '../../app/page.ts'
import type { ResultPage } from '../pager.ts'
import type { BookItem, BooksProps } from './books.tsx'
import type { FilterGroup, SearchOptions, SingleChoice, Values } from './filters.tsx'
import { useEffect, useRef, useState } from 'preact/hooks'
import { useSource } from '../context.tsx'
import { createPager, usePager } from '../pager.ts'
import { initialValue, normalize } from './filters.tsx'
import { useHistory } from './use-history.ts'

export interface BrowseQuery {
  keyword: string
  scope: string
  filters: Record<string, string>
  selections: Record<string, readonly string[]>
  sort?: string
  page: number
}

export interface BrowseOptions<T extends BookItem = BookItem> {
  queryKey?: readonly (string | number | boolean | null)[]
  subtitle?: ComponentChildren
  actions?: ComponentChildren
  onFilterOpen?: () => void
  hideRefresh?: boolean
  fixedLayout?: boolean
  title?: ComponentChildren
  header?: ComponentChildren
  footer?: ComponentChildren
  search?: SearchOptions | boolean
  filters?: readonly FilterGroup[]
  /** 仅在首次查询时选中，清除和重置仍使用各组的默认值。 */
  initialValues?: Values
  sort?: SingleChoice
  layout?: 'list' | 'grid'
  card?: BooksProps<T>['card']
  load: (ctx: PageContext, query: BrowseQuery) => Promise<ResultPage<T>>
  open?: (ctx: PageContext, url: string) => Promise<void>
}

/** 自绘列表可按站点条目标识判断分页进度，在展示时再合并同一本书。 */
export function useBrowse<T extends BookItem>(options: BrowseOptions<T>, itemKey: (book: T) => string = book => book.bookUrl) {
  const ctx = useSource()
  const search = options.search === true
    ? {}
    : options.search || undefined
  const scopes = search?.scopes ?? { title: '书名' }
  if (search?.authorScope && !Object.hasOwn(scopes, search.authorScope))
    throw new TypeError('search.authorScope')
  const groups = [
    ...(options.filters ?? []),
  ]
  if (options.sort)
    groups.push({ ...options.sort, key: 'sort' })
  if (options.filters?.some(group => !group.key || group.key === 'sort') || new Set(groups.map(group => group.key)).size !== groups.length)
    throw new TypeError('filter.key')
  const defaults = normalize(groups, {})
  const queryKey = JSON.stringify(options.queryKey)
  const latest = useRef(options.load)
  latest.current = options.load
  const mode = search?.mode ?? 'combined'
  function available(keyword: string) {
    return groups.filter(group => !keyword || mode === 'combined' || (mode !== 'independent' && mode.includes(group.key)))
  }
  function session(keyword: string, scope: string, values: Values) {
    const active = available(keyword)
    const filters: BrowseQuery['filters'] = {}
    const selections: BrowseQuery['selections'] = {}
    for (const { key } of active) {
      const value = values[key]
      if (Array.isArray(value))
        selections[key] = value
      else if (key !== 'sort')
        filters[key] = value
    }
    const sort = active.some(group => group.key === 'sort') && typeof values.sort === 'string'
      ? values.sort
      : undefined
    const query = {
      keyword,
      scope,
      values,
      queryKey,
      pager: createPager((page): Promise<ResultPage<T>> => latest.current(ctx, {
        keyword,
        scope: query.scope,
        filters: { ...filters },
        selections: { ...selections },
        sort,
        page,
      }), itemKey),
    }
    return query
  }
  const current = useRef<ReturnType<typeof session> | null>(null)
  if (!current.current) {
    const initial = options.initialValues
      ? normalize(groups, options.initialValues)
      : defaults
    current.current = session('', search
      ? initialValue({ options: scopes })
      : '', initial)
  }
  const [draft, setDraft] = useState('')
  const saved = useRef<{ query: ReturnType<typeof session>, scroll: number } | null>(null)
  const [, update] = useState(0)
  const previous = current.current
  const valid = normalize(groups, previous.values)
  if (previous.queryKey !== queryKey || JSON.stringify(valid) !== JSON.stringify(previous.values)) {
    current.current = session(previous.keyword, previous.scope, valid)
    saved.current = null
  }
  const pager = current.current.pager
  const load = usePager(() => current.current!.pager)
  useEffect(() => {
    if (!pager.page && !pager.failed && (!search?.only || current.current!.keyword))
      void load()
  }, [load, pager, search?.only])
  function select(keyword: string, scope: string, values?: Values) {
    const previous = current.current!
    if (values && JSON.stringify(values) === JSON.stringify(previous.values))
      return
    if (!values)
      setDraft(keyword)
    if (!keyword && !previous.keyword && !values) {
      if (previous.scope !== scope) {
        previous.scope = scope
        update(value => value + 1)
      }
      return
    }
    if (!values && keyword === previous.keyword && scope === previous.scope) {
      if (previous.pager.failed)
        void load()
      return
    }
    if (!keyword && saved.current) {
      const { query, scroll } = saved.current
      current.current = query
      saved.current = null
      update(value => value + 1)
      requestAnimationFrame(() => {
        if (current.current === query)
          window.scrollTo(0, scroll)
      })
      return
    }
    if (mode === 'independent' && keyword && !previous.keyword)
      saved.current = { query: previous, scroll: window.scrollY }
    current.current = session(keyword, scope, values ?? previous.values)
    window.scrollTo(0, 0)
    update(value => value + 1)
    if (keyword || !search?.only)
      void load()
  }
  const { add, ...history } = useHistory(ctx, search?.history, scopes)
  function submit(word: string, field: string) {
    if (word)
      add(word, field)
    select(word, field)
  }
  return {
    submit,
    draft,
    setDraft,
    ...history,
    ...current.current,
    active: available(current.current.keyword),
    select,
    load,
    search,
    scopes,
    defaults,
  }
}
