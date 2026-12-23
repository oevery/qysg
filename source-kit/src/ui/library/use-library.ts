import type { ComponentChildren } from 'preact'
import type { PageContext } from '../../app/page.ts'
import type { ResultPage } from '../pager.ts'
import type { BookActions, LibraryBook } from './books.tsx'
import type { FilterGroup, SearchOptions } from './filters.tsx'
import { useEffect, useRef, useState } from 'preact/hooks'
import { useSource } from '../context.tsx'
import { createPager, usePager } from '../pager.ts'
import { initialValue } from './filters.tsx'
import { useHistory } from './use-history.ts'

export interface LibraryQuery {
  keyword: string
  scope: string
  filters: Record<string, string>
  sort?: string
  page: number
}

export interface LibraryOptions {
  title?: string
  header?: ComponentChildren
  footer?: ComponentChildren
  search?: SearchOptions | boolean
  filters?: readonly FilterGroup[]
  sort?: Omit<FilterGroup, 'key'>
  grid?: boolean
  card?: (book: LibraryBook, actions: BookActions) => ComponentChildren
  load: (ctx: PageContext, query: LibraryQuery) => Promise<ResultPage<LibraryBook>>
  open?: (ctx: PageContext, url: string) => Promise<void>
}

type Values = Record<string, string>

export function useLibrary(options: LibraryOptions) {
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
  const defaults = Object.fromEntries(groups.map(group => [
    group.key,
    initialValue(group),
  ]))
  const mode = search?.mode ?? 'combined'
  function session(keyword: string, scope: string, values: Values) {
    const active = groups.filter(group => !keyword || mode === 'combined' || (mode !== 'independent' && mode.includes(group.key)))
    const filters = Object.fromEntries(active.filter(group => group.key !== 'sort').map(group => [group.key, values[group.key]]))
    const sort = active.some(group => group.key === 'sort')
      ? values.sort
      : undefined
    const query = {
      keyword,
      scope,
      values,
      active,
      pager: createPager((page): Promise<ResultPage<LibraryBook>> => options.load(ctx, {
        keyword,
        scope: query.scope,
        filters: { ...filters },
        sort,
        page,
      }), book => book.bookUrl),
    }
    return query
  }
  const current = useRef<ReturnType<typeof session> | null>(null)
  if (!current.current) {
    current.current = session('', search
      ? initialValue({ options: scopes })
      : '', defaults)
  }
  const [draft, setDraft] = useState('')
  const saved = useRef<{ query: ReturnType<typeof session>, scroll: number } | null>(null)
  const [, update] = useState(0)
  const load = usePager(() => current.current!.pager)
  useEffect(() => {
    if (!search?.only && !current.current!.keyword)
      void load()
  }, [load, search?.only])
  function select(keyword: string, scope: string, values?: Values) {
    const previous = current.current!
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
    if (keyword || !search?.only)
      void load()
    else
      update(value => value + 1)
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
    select,
    load,
    search,
    scopes,
    defaults,
  }
}
