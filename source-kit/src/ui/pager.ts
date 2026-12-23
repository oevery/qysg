import { useCallback, useRef, useState } from 'preact/hooks'

export interface ResultPage<T> {
  items: readonly T[]
  hasMore: boolean
  total?: number
}

/** 实例对应一次查询。刷新期间保留原列表，失败时重试同一页。 */
export function createPager<T>(load: (page: number) => Promise<ResultPage<T>>, key: (item: T) => string) {
  let items = new Map<string, T>()
  let total: number | undefined
  let page = 0
  let hasMore = true
  let pending: Promise<void> | undefined
  let failed = 0
  function request(next: number) {
    if (pending)
      return pending
    failed = 0
    pending = Promise.resolve().then(() => load(next)).then((result) => {
      const updated = next === 1
        ? new Map<string, T>()
        : new Map(items)
      for (const item of result.items) {
        const id = key(item)
        if (!updated.has(id))
          updated.set(id, item)
      }
      items = updated
      if (next === 1 || result.total !== undefined)
        total = result.total
      page = next
      hasMore = result.hasMore && result.items.length > 0
    }).catch(() => {
      failed = next
    }).finally(() => {
      pending = undefined
    })
    return pending
  }
  return {
    get items() { return Array.from(items.values()) },
    get total() { return total },
    get page() { return page },
    get loading() { return !!pending },
    get failed() { return !!failed },
    get hasMore() { return hasMore },
    refresh: () => request(1),
    next: () => hasMore || failed
      ? request(failed || page + 1)
      : Promise.resolve(),
  }
}

export function usePager<T>(current: () => ReturnType<typeof createPager<T>>) {
  const [, redraw] = useState(0)
  const latest = useRef(current)
  latest.current = current
  return useCallback(async (refresh = false) => {
    const target = latest.current()
    const request = refresh
      ? target.refresh()
      : target.next()
    redraw(value => value + 1)
    await request
    if (target === latest.current())
      redraw(value => value + 1)
  }, [])
}
