import type { ComponentChildren, RefObject } from 'preact'
import styles from './sheet.module.css'

interface SheetProps {
  title: string
  dialogRef: RefObject<HTMLDialogElement>
  children: ComponentChildren
  footer?: ComponentChildren
}

export function Sheet({ title, dialogRef, children, footer }: SheetProps) {
  return (
    <dialog
      ref={dialogRef}
      class={styles.sheet}
      aria-label={title}
      onClick={(event) => {
        const panel = event.currentTarget
        if (event.target !== panel)
          return
        const rect = panel.getBoundingClientRect()
        if (event.clientY < rect.top || event.clientX < rect.left || event.clientX > rect.right)
          panel.close()
      }}
    >
      <header>
        <strong>{title}</strong>
        <button class="qysg-link" type="button" onClick={() => dialogRef.current?.close()}>取消</button>
      </header>
      <div class={styles.content}>{children}</div>
      {footer && <footer>{footer}</footer>}
    </dialog>
  )
}
