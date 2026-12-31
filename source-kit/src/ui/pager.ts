import type { SourceErrorCode } from '../types/runtime.ts'
import { useCallback, useRef, useState } from 'preact/hooks'
import { accessMessage, SourceError } from '../core/errors.ts'

export interface ResultPage<T> {
  items: readonly T[]
  hasMore: boolean
  /** 本页被过滤的原始条目标识，与可见项使用同一种键，仅用于判断分页进度。 */
  skippedKeys?: readonly string[]
  total?: number
  /** 本次查询的最大页码。第一页或刷新时可设置，后续响应可更新。 */
  maxPages?: number
}

export interface PageDiagnostic {
  page: number
  code: SourceErrorCode
  message: string
}

function failureMessage(error: SourceError) {
  const access = accessMessage(error.context)
  if (access)
    return access
  switch (error.code) {
    case 'timeout': return '请求超时'
    case 'transport': return '网络请求失败'
    case 'http': return '站点请求失败'
    case 'parse':
    case 'response':
    case 'encoding': return '页面解析失败'
    default: return '加载失败'
  }
}

/** 实例对应一次查询。刷新期间保留原列表，失败时重试同一页。 */
export function createPager<T>(load: (page: number) => Promise<ResultPage<T>>, key: (item: T) => string) {
  let items = new Map<string, T>()
  const skipped = new Set<string>()
  let total: number | undefined
  let page = 0
  let hasMore = true
  let pending: Promise<void> | undefined
  let failed = 0
  let repeated = 0
  let maxPages: number | undefined
  let diagnostic: PageDiagnostic | undefined
  function request(next: number) {
    if (pending)
      return pending
    failed = 0
    diagnostic = undefined
    pending = Promise.resolve().then(() => load(next)).then((result) => {
      if (result.maxPages !== undefined && (!Number.isSafeInteger(result.maxPages) || result.maxPages < 1))
        throw new RangeError('maxPages')
      const updated = next === 1
        ? new Map<string, T>()
        : new Map(items)
      for (const item of result.items) {
        const id = key(item)
        if (!updated.has(id))
          updated.set(id, item)
      }
      // 过滤掉的投稿也能证明上游在推进，后续可见时仍可加入列表。
      if (next === 1)
        skipped.clear()
      const before = skipped.size
      for (const id of result.skippedKeys ?? []) {
        if (!updated.has(id))
          skipped.add(id)
      }
      repeated = next > 1 && updated.size === items.size && skipped.size === before
        ? repeated + 1
        : 0
      items = updated
      if (next === 1 || result.maxPages !== undefined)
        maxPages = result.maxPages
      if (next === 1 || result.total !== undefined)
        total = result.total
      page = next
      hasMore = result.hasMore && (result.items.length > 0 || !!result.skippedKeys?.length)
      if (hasMore && repeated >= 2) {
        diagnostic = { page, code: 'pagination', message: '连续两页没有新内容，已停止加载' }
        hasMore = false
      }
      else if (hasMore && maxPages !== undefined && page >= maxPages) {
        diagnostic = { page, code: 'budget', message: '已达到加载页数上限' }
        hasMore = false
      }
    }).catch((error: unknown) => {
      failed = next
      diagnostic = error instanceof SourceError
        ? {
            page: next,
            code: error.code,
            message: failureMessage(error),
          }
        : { page: next, code: 'operation', message: '加载失败' }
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
    get diagnostic() { return diagnostic },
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
