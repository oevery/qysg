import type { ComponentChildren } from 'preact'
import type { useBrowse } from './use-browse.ts'
import { Fragment } from 'preact'
import { useRef, useState } from 'preact/hooks'
import { Select } from '../select.tsx'
import { Sheet } from '../sheet.tsx'
import styles from './browse.module.css'

export interface SingleChoice {
  label: string
  options: Record<string, string>
  default?: string
  multiple?: false
}

export type FilterGroup = { key: string } & (SingleChoice | {
  label: string
  multiple: true
  options: Record<string, string>
  max?: number
  loading?: boolean
  retry?: () => void
})

export interface SearchOptions {
  placeholder?: string
  scopes?: Record<string, string>
  authorScope?: string
  /** 数组只保留列出的筛选键，排序键为 sort。 */
  mode?: 'combined' | 'independent' | readonly string[]
  history?: boolean | string
  only?: boolean
}

export type Values = Record<string, string | string[]>

export function initialValue(group: Pick<SingleChoice, 'options' | 'default'>) {
  const value = group.default ?? Object.keys(group.options)[0]
  if (value === undefined || !Object.hasOwn(group.options, value))
    throw new TypeError('filter.default')
  return value
}

export function normalize(groups: FilterGroup[], values: Values): Values {
  const result: Values = {}
  for (const group of groups) {
    const value = values[group.key]
    if (group.multiple) {
      result[group.key] = Array.isArray(value)
        ? value.filter(item => Object.hasOwn(group.options, item)).slice(0, group.max)
        : []
    }
    else {
      const fallback = initialValue(group)
      result[group.key] = typeof value === 'string' && Object.hasOwn(group.options, value)
        ? value
        : fallback
    }
  }
  return result
}

function toggle(values: string[], item: string) {
  return values.includes(item)
    ? values.filter(value => value !== item)
    : [...values, item]
}

export function FilterSheet({ browse, children, onOpen }: {
  browse: ReturnType<typeof useBrowse>
  children?: ComponentChildren
  onOpen?: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { active, values, select, scope, keyword, defaults } = browse
  const [draft, setDraft] = useState(values)
  const groups = active.filter(group => group.key !== 'sort')
  const sort = active.find(group => group.key === 'sort')
  const selected = active.map((group) => {
    const current = values[group.key]
    const items = Array.isArray(current)
      ? current
      : current === defaults[group.key]
        ? []
        : [current]
    return { group, items, current }
  }).filter(row => row.items.length)
  const count = selected.filter(row => row.group.key !== 'sort').reduce((total, row) => total + row.items.length, 0)
  const reset = {
    ...values,
    ...normalize(groups, {}),
  }
  const choices = normalize(groups, draft)
  function apply(next: Values) {
    select(keyword, scope, next)
  }
  function clear() {
    apply({
      ...values,
      ...normalize(active, {}),
    })
  }
  return (
    <>
      <div class={styles.toolbar}>
        {groups.length > 0 && (
          <button
            class="qysg-link"
            type="button"
            onClick={() => {
              setDraft(values)
              dialog.current!.showModal()
              onOpen?.()
            }}
          >
            筛选
            {count
              ? ` ${count}`
              : ''}
            <span class={styles.chevron} />
          </button>
        )}
        {sort && typeof values.sort === 'string' && (
          <Select label={sort.label} options={sort.options} value={values.sort} onChange={value => apply({ ...values, sort: value })} />
        )}
        {children}
      </div>
      {selected.length > 0 && (
        <dl class={styles.summary}>
          {selected.map(({ group: { key, label, options }, items, current }, index) => (
            <Fragment key={key}>
              <dt>{label}</dt>
              <dd class={styles.chips}>
                {items.map(item => (
                  <button
                    type="button"
                    key={item}
                    class="qysg-button"
                    aria-label={`移除${label}：${options[item]}`}
                    onClick={() => apply({
                      ...values,
                      [key]: Array.isArray(current)
                        ? toggle(current, item)
                        : defaults[key],
                    })}
                  >
                    {`${options[item]} ×`}
                  </button>
                ))}
                {index === selected.length - 1 && (
                  <button class="qysg-link" type="button" onClick={clear}>清除筛选</button>
                )}
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
      <Sheet
        title="筛选条件"
        dialogRef={dialog}
        footer={(
          <form
            class={styles.apply}
            method="dialog"
            onSubmit={() => apply({
              ...values,
              ...choices,
            })}
          >
            <button class="qysg-button" type="button" onClick={() => setDraft(reset)}>重置</button>
            <button class="qysg-button" type="submit">确认</button>
          </form>
        )}
      >
        {groups.map((group) => {
          const current = choices[group.key]
          return (
            <fieldset class={styles.group} key={group.key}>
              <legend>
                {group.label}
                {Array.isArray(current) && current.length > 0 && ` · 已选 ${current.length}`}
              </legend>
              {group.multiple && group.loading && <span role="status">正在加载…</span>}
              {group.multiple && group.retry && <button class="qysg-link" type="button" onClick={group.retry}>加载失败，点击重试</button>}
              <div class={styles.chips}>
                {Object.entries(group.options).map(([value, label]) => {
                  const pressed = Array.isArray(current)
                    ? current.includes(value)
                    : current === value
                  const full = group.multiple && group.max !== undefined && current.length >= group.max
                  return (
                    <button
                      type="button"
                      class="qysg-button"
                      key={value}
                      aria-pressed={pressed}
                      disabled={full && !pressed}
                      onClick={() => setDraft({
                        ...choices,
                        [group.key]: Array.isArray(current)
                          ? toggle(current, value)
                          : value,
                      })}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            </fieldset>
          )
        })}
      </Sheet>
    </>
  )
}
