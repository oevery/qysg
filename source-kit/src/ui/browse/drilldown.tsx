import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'

/** 保留列表实例，在当前页面内打开一层详情。 */
export function Drilldown<T>({ children, detail, backLabel = '返回' }: {
  children: (open: (item: T) => void) => ComponentChildren
  detail: (item: T) => ComponentChildren
  backLabel?: string
}) {
  const [selected, setSelected] = useState<{ item: T }>()
  const scroll = useRef<number>()
  function open(item: T) {
    scroll.current = window.scrollY
    setSelected({ item })
  }
  useLayoutEffect(() => {
    if (selected) {
      window.scrollTo(0, 0)
    }
    else if (scroll.current !== undefined) {
      window.scrollTo(0, scroll.current)
      scroll.current = undefined
    }
  }, [selected])
  return (
    <>
      <div hidden={!!selected}>{children(open)}</div>
      {selected && (
        <>
          <button type="button" class="qysg-link" onClick={() => setSelected(undefined)}>
            {`‹ ${backLabel}`}
          </button>
          {detail(selected.item)}
        </>
      )}
    </>
  )
}
