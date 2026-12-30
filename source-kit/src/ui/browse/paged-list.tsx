import type { ComponentChildren } from 'preact'
import type { ResultPage } from '../pager.ts'
import type { BrowseOptions } from './use-browse.ts'
import { useEffect, useRef, useState } from 'preact/hooks'
import { createPager, usePager } from '../pager.ts'
import styles from './browse.module.css'

type Pager<T> = ReturnType<typeof createPager<T>>

export function ListItem({ leading, title, subtitle, trailing, children, onClick }: {
  leading?: ComponentChildren
  title: ComponentChildren
  subtitle?: ComponentChildren
  trailing?: ComponentChildren
  children?: ComponentChildren
  onClick?: () => void
}) {
  const content = (
    <>
      {leading}
      <span class={styles.itemText}>
        {title}
        {subtitle != null && <span class={styles.subtitle}>{subtitle}</span>}
        {children}
      </span>
      {trailing}
    </>
  )
  return onClick
    ? <button type="button" class={styles.item} onClick={onClick}>{content}</button>
    : <div class={styles.item}>{content}</div>
}

export function ListStatus<T>({ pager, load, empty }: {
  pager: Pager<T>
  load: () => Promise<void>
  empty: ComponentChildren
}) {
  if (pager.loading || (!pager.page && !pager.failed)) {
    return (
      <div class="qysg-status" role="status">
        正在加载…
        {!pager.page && <div class="qysg-skeleton" aria-hidden="true" />}
      </div>
    )
  }
  if (pager.failed) {
    return (
      <button class="qysg-link qysg-more" onClick={() => load()}>
        {pager.diagnostic?.message}
        ，点击重试
      </button>
    )
  }
  if (pager.diagnostic)
    return <div class="qysg-status" role="status">{pager.diagnostic.message}</div>
  if (pager.hasMore)
    return <button class="qysg-link qysg-more" onClick={() => load()}>加载更多</button>
  return <div class="qysg-status">{pager.items.length ? '已全部加载' : empty}</div>
}

interface ListProps<T> {
  queryKey?: BrowseOptions['queryKey']
  load: (page: number) => Promise<ResultPage<T>>
  itemKey: (item: T) => string
  renderHeader?: (state: {
    refresh: () => Promise<void>
    loading: boolean
    count: number
    total?: number
  }) => ComponentChildren
  renderItem: (item: T, index: number) => ComponentChildren
  empty?: ComponentChildren
}

export function PagedList<T>(props: ListProps<T>) {
  return <ListSession key={JSON.stringify(props.queryKey)} {...props} />
}

function ListSession<T>(props: ListProps<T>) {
  const latest = useRef(props)
  latest.current = props
  const [pager] = useState(() => createPager<T>(page => latest.current.load(page), item => latest.current.itemKey(item)))
  const load = usePager(() => pager)
  useEffect(() => {
    void load()
  }, [pager, load])
  const items = pager.items
  return (
    <>
      {props.renderHeader?.({
        refresh: () => load(true),
        loading: pager.loading || (!pager.page && !pager.failed),
        count: items.length,
        total: pager.total,
      })}
      {items.map((item, index) => <div key={props.itemKey(item)}>{props.renderItem(item, index)}</div>)}
      <ListStatus pager={pager} load={load} empty={props.empty ?? '暂无内容'} />
    </>
  )
}
