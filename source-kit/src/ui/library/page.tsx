import type { ComponentChildren } from 'preact'
import type { LibraryOptions } from './use-library.ts'
import { useState } from 'preact/hooks'
import { useSource } from '../context.tsx'
import { BookList } from './books.tsx'
import { FilterSheet } from './filters.tsx'
import styles from './library.module.css'
import { SearchBar } from './search.tsx'
import { useLibrary } from './use-library.ts'

export function Page({ children }: { children: ComponentChildren }) {
  return <section>{children}</section>
}

export function LibraryPage(options: LibraryOptions) {
  const library = useLibrary(options)
  const { pager, keyword, load, search } = library
  const items = pager.items
  const [grid, setGrid] = useState(options.grid)
  const ctx = useSource()
  const visible = !search?.only || !!keyword
  const loading = pager.loading || (!pager.page && !pager.failed)
  return (
    <Page>
      <div class={styles.heading}>
        {options.header ?? <h1 class="qysg-title">{options.title ?? '书库'}</h1>}
        {visible && (
          <div class={styles.tools}>
            <button type="button" class="qysg-link" disabled={loading} aria-label="刷新" onClick={() => load(true)}><span class={styles.refresh}>↻</span></button>
            <button type="button" class="qysg-link" aria-label={grid ? '切换列表' : '切换网格'} onClick={() => setGrid(!grid)}>
              <span class={grid ? styles.listIcon : styles.gridIcon} />
            </button>
          </div>
        )}
      </div>
      <div class={styles.sticky}>
        {search && <SearchBar library={library} />}
        {visible && (
          <FilterSheet library={library}>
            <small aria-live="polite">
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
              ? author => library.submit(author, search.authorScope!)
              : undefined}
            onOpen={options.open
              ? url => options.open!(ctx, url)
              : undefined}
          />
          {loading
            ? (
                <div class="qysg-status" role="status">
                  正在加载…
                  {!items.length && <div class="qysg-skeleton" aria-hidden="true" />}
                </div>
              )
            : pager.failed
              ? <button class="qysg-link qysg-more" onClick={() => load()}>加载失败，点击重试</button>
              : pager.hasMore
                ? <button class="qysg-link qysg-more" onClick={() => load()}>加载更多</button>
                : <p class="qysg-status">{items.length ? '已全部加载' : '没有找到书籍'}</p>}
        </>
      )}
      {!visible && !library.history.length && !library.historyError && <p class="qysg-status">输入关键词开始搜索</p>}
      {options.footer}
    </Page>
  )
}
