import { useRef } from 'preact/hooks'
import styles from './select.module.css'
import { Sheet } from './sheet.tsx'

interface SelectProps {
  label: string
  name?: string
  options: Record<string, string> | readonly string[]
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  showLabel?: boolean
}

export function Select({ label, name, options, value, onChange, disabled, showLabel }: SelectProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const entries: [string, string][] = Array.isArray(options)
    ? options.map(text => [text, text])
    : Object.entries(options)
  const current = entries.find(([key]) => key === value)?.[1] ?? value
  function open(trigger: HTMLButtonElement) {
    trigger.focus({ preventScroll: true })
    const panel = dialog.current!
    panel.showModal()
    const selected = panel.querySelector<HTMLButtonElement>('[aria-pressed=true]') ?? panel.querySelector<HTMLButtonElement>('[aria-pressed]')
    selected?.focus()
  }
  return (
    <>
      <button
        type="button"
        name={name}
        value={value}
        class="qysg-select"
        aria-haspopup="dialog"
        aria-label={`${label}，${current}`}
        disabled={disabled || !entries.length}
        onClick={event => open(event.currentTarget)}
      >
        {showLabel && <span>{label}</span>}
        <span>{current}</span>
      </button>
      <Sheet title={label} dialogRef={dialog}>
        <div class={styles.options}>
          {entries.map(([key, text], index) => (
            <button
              key={key}
              type="button"
              value={key}
              aria-pressed={value === key}
              onKeyDown={(event) => {
                const last = entries.length - 1
                const positions: Record<string, number> = {
                  ArrowDown: Math.min(index + 1, last),
                  ArrowUp: Math.max(index - 1, 0),
                  Home: 0,
                  End: last,
                }
                const next = positions[event.key]
                if (next === undefined)
                  return
                event.preventDefault()
                const target = event.currentTarget.parentElement!.children[next] as HTMLButtonElement
                target.focus()
              }}
              onClick={() => {
                dialog.current!.close()
                if (key !== value)
                  onChange(key)
              }}
            >
              {text}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  )
}
