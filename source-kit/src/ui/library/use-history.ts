import type { PageContext } from '../../app/page.ts'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'

export interface HistoryItem { word: string, scope: string }
type Edit = (items: HistoryItem[]) => HistoryItem[]

function without(items: HistoryItem[], target: HistoryItem) {
  return items.filter(item => item.word !== target.word || item.scope !== target.scope)
}

export function useHistory({ cache, notify }: PageContext, setting: boolean | string | undefined, scopes: Record<string, string>) {
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [historyError, setError] = useState('')
  const edit = useRef<(change: Edit) => void>()
  // 选项和回调可随渲染更新，只有存储或键变化才重新读取历史。
  const latest = useRef({ scopes, notify })
  latest.current = { scopes, notify }
  const key = setting === true
    ? 'qysg.library.history'
    : setting
  useLayoutEffect(() => {
    setHistory([])
    setError('')
    if (!key)
      return

    let active = true
    const changes: Edit[] = []
    let writes = Promise.resolve()
    const save = (snapshot: HistoryItem[]) => {
      writes = writes.then(async () => {
        await cache.set(key, JSON.stringify(snapshot))
        if (active)
          setError('')
      }).catch(() => {
        if (active)
          latest.current.notify('搜索记录仅在本页有效')
      })
    }

    // 读取期间先更新界面，读完后按原顺序在持久化记录上重放操作。
    edit.current = (change) => {
      changes.push(change)
      setHistory(change)
    }
    void cache.get(key).then((data) => {
      let stored: HistoryItem[] = []
      try {
        const parsed: unknown = data?.trim()
          ? JSON.parse(data)
          : []
        if (!Array.isArray(parsed))
          throw new TypeError('history')
        stored = parsed.filter(item => typeof item?.word === 'string' && typeof item.scope === 'string' && Object.hasOwn(latest.current.scopes, item.scope)).slice(0, 10)
      }
      catch {
        if (active)
          setError('历史记录格式异常，重新搜索后将更新')
      }
      let items = changes.reduce((list, change) => change(list), stored)
      if (changes.length)
        save(items)
      if (!active)
        return
      setHistory(items)
      edit.current = (change) => {
        items = change(items)
        setHistory(items)
        save(items)
      }
    }, () => {
      // 未读到原记录时仅保留本页操作，避免用不完整列表覆盖缓存。
      if (active) {
        setError('读取搜索历史失败，搜索记录仅在本页有效')
        edit.current = change => setHistory(change)
      }
    })
    return () => {
      active = false
      edit.current = undefined
    }
  }, [key, cache])
  return {
    history,
    historyError,
    add(word: string, scope: string) {
      const entry = { word, scope }
      edit.current?.(items => [
        entry,
        ...without(items, entry),
      ].slice(0, 10))
    },
    removeHistory: (entry: HistoryItem) => edit.current?.(items => without(items, entry)),
    clearHistory: () => edit.current?.(() => []),
  }
}
