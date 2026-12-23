import type { ComponentChildren } from 'preact'
import type { useLibrary } from './use-library.ts'
import { useRef, useState } from 'preact/hooks'
import { Select } from '../select.tsx'
import { Sheet } from '../sheet.tsx'
import styles from './library.module.css'

export interface FilterGroup {
  key: string
  label: string
  options: Record<string, string>
  /** 未指定时使用第一项。 */
  default?: string
}

export interface SearchOptions {
  placeholder?: string
  scopes?: Record<string, string>
  authorScope?: string
  /** 数组只保留列出的筛选键，排序键为 sort。 */
  mode?: 'combined' | 'independent' | readonly string[]
  history?: boolean | string
  /** 纯搜索页在提交前显示历史。 */
  only?: boolean
}

export function initialValue(group: Pick<FilterGroup, 'options' | 'default'>) {
  const value = group.default ?? Object.keys(group.options)[0]
  if (value === undefined || !Object.hasOwn(group.options, value))
    throw new TypeError('filter.default')
  return value
}

export function FilterSheet({ library, children }: { library: ReturnType<typeof useLibrary>, children?: ComponentChildren }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { active, values, select, scope, keyword, defaults } = library
  const [draft, setDraft] = useState(values)
  const groups = active.filter(group => group.key !== 'sort')
  const sort = active.find(group => group.key === 'sort')
  const selected = groups.filter(group => values[group.key] !== defaults[group.key])
  const reset = {
    ...values,
    ...Object.fromEntries(groups.map(group => [group.key, defaults[group.key]])),
  }
  function apply(next: Record<string, string>) {
    select(keyword, scope, next)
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
            }}
          >
            筛选
            {selected.length
              ? ` ${selected.length}`
              : ''}
            <span class={styles.chevron} />
          </button>
        )}
        {sort && (
          <Select label={sort.label} options={sort.options} value={values.sort} onChange={value => apply({ ...values, sort: value })} />
        )}
        {children}
      </div>
      {selected.length > 0 && (
        <div class={styles.chips}>
          {selected.map(({ key, label, options }) => (
            <button type="button" key={key} class="qysg-button" aria-label={`移除${label}：${options[values[key]]}`} onClick={() => apply({ ...values, [key]: defaults[key] })}>
              {options[values[key]]}
              {' '}
              ×
            </button>
          ))}
          <button class="qysg-link" type="button" onClick={() => apply(reset)}>清除筛选</button>
        </div>
      )}
      <Sheet
        title="筛选条件"
        dialogRef={dialog}
        footer={(
          <form class={styles.apply} method="dialog" onSubmit={() => apply(draft)}>
            <button class="qysg-button" type="button" onClick={() => setDraft(reset)}>重置</button>
            <button class="qysg-button" type="submit">确认</button>
          </form>
        )}
      >
        {groups.map(group => (
          <fieldset class={styles.group} key={group.key}>
            <legend>{group.label}</legend>
            <div class={styles.chips}>
              {Object.entries(group.options).map(([value, label]) =>
                <button type="button" class="qysg-button" key={value} aria-pressed={draft[group.key] === value} onClick={() => setDraft({ ...draft, [group.key]: value })}>{label}</button>)}
            </div>
          </fieldset>
        ))}
      </Sheet>
    </>
  )
}
