import type { SettingsInput } from '../presentation/settings.ts'
import { useState } from 'preact/hooks'
import { fieldError } from '../presentation/settings.ts'
import { useSource } from './context.tsx'
import { Select } from './select.tsx'
import styles from './settings.module.css'
import { Tabs } from './tabs.tsx'

export function SettingsPage() {
  const { input } = useSource()
  if (!input || typeof input !== 'object' || !('fields' in input) || !Array.isArray(input.fields) || !('marker' in input) || typeof input.marker !== 'string')
    throw new TypeError('settings.input')
  const { fields, marker, values, title, panels } = input as SettingsInput
  const [draft, setDraft] = useState(values)
  const [reset, setReset] = useState<'original' | 'reset' | 'edited'>('original')
  function change(key: string, value: string) {
    setDraft({ ...draft, [key]: value })
    if (reset === 'reset')
      setReset('edited')
  }
  const [active, setActive] = useState(panels?.[0]?.id)
  const errors = new Set<string>()
  let error = ''
  const controls = fields.map(({ config, item, hint, placeholder, descriptions }) => {
    const { name, when, type, choices } = config
    const hidden = !!when && draft[when.key] !== when.value
    const value = draft[name]
    const message = hidden
      ? ''
      : fieldError(config, value)
    if (message)
      errors.add(name)
    if (message && !error)
      error = `请检查「${item.title}」：${message}`
    return (
      <fieldset class={styles.field} key={name} hidden={hidden}>
        {choices
          ? (
              <label class={styles.inline}>
                {item.title}
                <input class="qysg-switch" name={name} aria-label={item.title} type="checkbox" role="switch" checked={value === choices[1]} onChange={event => change(name, choices[Number(event.currentTarget.checked)])} />
              </label>
            )
          : item.kind === 'select'
            ? <Select label={item.title} name={name} showLabel options={item.options} value={value} onChange={next => change(name, next)} />
            : (
                <label class={styles.stacked}>
                  <span>{item.title}</span>
                  <input
                    class="qysg-input"
                    name={name}
                    aria-label={item.title}
                    aria-invalid={!!message}
                    type={type === 'url'
                      ? 'url'
                      : 'text'}
                    inputMode={type === 'number'
                      ? 'decimal'
                      : undefined}
                    placeholder={placeholder}
                    value={value}
                    onInput={event => change(name, event.currentTarget.value)}
                  />
                </label>
              )}
        {(descriptions?.[value] || hint) && <small>{descriptions?.[value] ?? hint}</small>}
        {message && <div class="qysg-error" role="alert">{message}</div>}
      </fieldset>
    )
  })
  function locateError() {
    const [name] = errors
    setActive(panels?.find(panel => panel.fields.includes(name))?.id)
    const doc = document
    doc.defaultView?.requestAnimationFrame(() => {
      doc.getElementsByName(name)[0]?.focus()
    })
  }
  const result = reset === 'reset'
    ? 'reset'
    : (reset === 'edited'
        ? 'reset:'
        : '') + encodeURIComponent(JSON.stringify(draft))
  return (
    <>
      <h1 class="qysg-title">{title}</h1>
      {panels
        ? (
            <Tabs
              active={active}
              onSelect={setActive}
              items={panels.map(panel => ({
                ...panel,
                invalid: panel.fields.some(field => errors.has(field)),
                content: controls.filter((_, index) => panel.fields.includes(fields[index].config.name)),
              }))}
            />
          )
        : controls}
      <button
        type="button"
        class="qysg-link"
        data-action="reset"
        onClick={() => {
          setReset('reset')
          setDraft(Object.fromEntries(fields.map(({ config }) => [config.name, config.initial])))
        }}
      >
        恢复默认设置
      </button>
      <p
        class={error && reset !== 'reset'
          ? 'qysg-error'
          : styles.hint}
        role="status"
      >
        {reset === 'reset'
          ? '已填入默认值，点右上角 ✓ 确认恢复'
          : error
            ? (
                <button class="qysg-link qysg-error" type="button" onClick={locateError}>
                  {error}
                  {' '}
                  ›
                </button>
              )
            : '点右上角 ✓ 保存，关闭则放弃修改' }
      </p>
      <span hidden id={marker}>
        {error && reset !== 'reset'
          ? ''
          : result}
      </span>
    </>
  )
}
