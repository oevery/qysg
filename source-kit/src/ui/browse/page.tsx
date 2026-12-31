import type { ComponentChildren } from 'preact'
import type { BookItem } from './books.tsx'
import type { BrowseOptions } from './use-browse.ts'
import { useContext, useLayoutEffect, useState } from 'preact/hooks'
import { SourceContext, useSource } from '../context.tsx'
import { retryFailedImages } from '../source-image.tsx'
import { BookList } from './books.tsx'
import styles from './browse.module.css'
import { FilterSheet } from './filters.tsx'
import { ListStatus } from './paged-list.tsx'
import { SearchBar } from './search.tsx'
import { useBrowse } from './use-browse.ts'

export function Page({ children }: { children: ComponentChildren }) {
  return <section>{children}</section>
}

function RefreshButton({ loading, onRefresh }: { loading?: boolean, onRefresh: () => void }) {
  const ctx = useContext(SourceContext)
  function refresh() {
    if (ctx)
      retryFailedImages(ctx)
    onRefresh()
  }
  return (
    <button type="button" class="qysg-link" disabled={loading} aria-label="刷新" onClick={refresh}>
      <span class={styles.refresh}>↻</span>
    </button>
  )
}

export function PageHeader({ leading, title, subtitle, actions, children, onRefresh, loading }: {
  leading?: ComponentChildren
  title?: ComponentChildren
  subtitle?: ComponentChildren
  actions?: ComponentChildren
  onRefresh?: () => void
  loading?: boolean
  children?: ComponentChildren
}) {
  return (
    <header>
      <div class={styles.heading}>
        {leading}
        <div style={{ flex: 1, minWidth: 0 }}>
          {title && <h1 class="qysg-title">{title}</h1>}
          {subtitle && <div class={styles.subtitle}>{subtitle}</div>}
        </div>
        {actions}
        {onRefresh && <div class={styles.tools}><RefreshButton loading={loading} onRefresh={onRefresh} /></div>}
      </div>
      {children}
    </header>
  )
}

/** 选项变化时保留有效值，否则选默认项或首项。空组选中值为 undefined。 */
export function useSelection(options: Record<string, string>, fallback?: string) {
  const initial = fallback !== undefined && Object.hasOwn(options, fallback)
    ? fallback
    : Object.keys(options).at(0)
  const [selected, setSelected] = useState(initial)
  const value = selected !== undefined && Object.hasOwn(options, selected)
    ? selected
    : initial
  useLayoutEffect(() => {
    if (selected !== value)
      setSelected(value)
  }, [selected, value])
  return {
    value,
    control: value === undefined
      ? undefined
      : { options, value, onChange: setSelected },
  }
}

export function Segmented({ label, options, value, onChange }: {
  label: string
  options: Record<string, string>
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div role="group" aria-label={label} class={styles.segments}>
      {Object.entries(options).map(([id, text]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>
      ))}
    </div>
  )
}

export function BrowsePage<T extends BookItem>(options: BrowseOptions<T>) {
  const browse = useBrowse(options)
  const { pager, keyword, load, search } = browse
  const items = pager.items
  const [grid, setGrid] = useState(options.layout === 'grid')
  const ctx = useSource()
  const visible = !search?.only || !!keyword
  const loading = pager.loading || (!pager.page && !pager.failed)
  const tools = visible && (
    <div class={styles.tools}>
      {options.actions}
      {!options.hideRefresh && <RefreshButton loading={loading} onRefresh={() => load(true)} />}
      {!options.fixedLayout && (
        <button type="button" class="qysg-link" aria-label={grid ? '切换列表' : '切换网格'} onClick={() => setGrid(!grid)}>
          <span class={grid ? styles.listIcon : styles.gridIcon} />
        </button>
      )}
    </div>
  )
  return (
    <Page>
      {options.header ?? <PageHeader title={options.title} subtitle={options.subtitle} actions={tools} />}
      <div class={styles.sticky}>
        {search && <SearchBar browse={browse} />}
        {visible && (
          <FilterSheet browse={browse} onOpen={options.onFilterOpen}>
            <small aria-live="polite">
              {pager.total !== undefined && `共 ${pager.total} 本 · `}
              {pager.page
                ? `已加载 ${items.length} 本`
                : ''}
            </small>
          </FilterSheet>
        )}
      </div>
      {visible && (
        <>
          <BookList
            books={items}
            grid={grid}
            card={options.card}
            onAuthor={search?.authorScope
              ? author => browse.submit(author, search.authorScope!)
              : undefined}
            onOpen={options.open
              ? url => options.open!(ctx, url)
              : undefined}
          />
          <ListStatus pager={pager} load={load} empty="没有找到书籍" />
        </>
      )}
      {!visible && !browse.history.length && !browse.historyError && <p class="qysg-status">输入关键词开始搜索</p>}
      {options.footer}
    </Page>
  )
}
