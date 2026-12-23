import type { ComponentChildren } from 'preact'
import { createContext } from 'preact'
import { useContext, useLayoutEffect, useRef, useState } from 'preact/hooks'

import styles from './tabs.module.css'

const Visibility = createContext<boolean | null>(null)

interface Tab {
  id: string
  label: string
  invalid?: boolean
  content: ComponentChildren
}

export function Tabs({ items, initial, active, onSelect, restoreScroll = false, onShow }: {
  items: Tab[]
  initial?: string
  active?: string
  onSelect?: (id: string) => void
  restoreScroll?: boolean
  onShow?: (id: string) => void
}) {
  const ids = new Set(items.map(item => item.id))
  if (!items.length || ids.size !== items.length || items.some(item => !item.id.trim()))
    throw new TypeError('tabs.id')
  const [local, setSelected] = useState(initial ?? items[0].id)
  const selected = active ?? local
  const positions = useRef(new Map<string, number>())
  const visited = useRef(new Set<string>())
  const parent = useContext(Visibility)
  const visible = parent !== false
  const current = items.some(item => item.id === selected)
    ? selected
    : items[0]?.id
  if (visible)
    visited.current.add(current)
  const shown = useRef<string>()
  useLayoutEffect(() => {
    const next = visible ? current : undefined
    if (shown.current === next)
      return
    shown.current = next
    if (next) {
      onShow?.(current)
      if (restoreScroll)
        window.scrollTo(0, positions.current.get(current) ?? 0)
    }
  }, [
    visible,
    current,
    onShow,
    restoreScroll,
  ])
  function select(id: string) {
    positions.current.set(current, window.scrollY)
    setSelected(id)
    onSelect?.(id)
  }
  return (
    <>
      {items.length > 1 && (
        <nav
          class={styles.tabs}
          style={{
            position: parent === null
              ? 'sticky'
              : 'static',
          }}
        >
          {items.map(({ id, label, invalid }) => (
            <button
              type="button"
              aria-label={invalid
                ? `${label}，请检查`
                : undefined}
              data-invalid={invalid || undefined}
              key={id}
              aria-pressed={id === current}
              onClick={() => select(id)}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
      {items.map(({ id, content }) => (
        <section
          key={id}
          style={parent === null && items.length > 1
            ? { '--qysg-tabs-offset': 'calc(var(--qysg-control-height) + 1px)' }
            : undefined}
          data-tab={id}
          hidden={current !== id}
        >
          <Visibility.Provider value={visible && current === id}>{visited.current.has(id) && content}</Visibility.Provider>
        </section>
      ))}
    </>
  )
}
