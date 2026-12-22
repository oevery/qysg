import type { Slot } from './fragment.ts'
import { button } from './components.ts'
import { choices, iconButton, sheet, toolbar } from './controls.ts'
import { field, form } from './form.ts'
import { escape, html } from './fragment.ts'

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

function picker(label: string, name: string, options: Record<string, string>, value: string) {
  const items = Object.entries(options).map(([key, text]) =>
    `<option value="${escape(key)}"${key === value
      ? ' selected'
      : ''}>${escape(text)}</option>`)
  return html(`<label class="picker"><select aria-label="${escape(label)}" name="${escape(name)}">${items.join('')}</select></label>`)
}

export function searchBar(options: SearchOptions = {}) {
  const scopes = options.scopes ?? { title: '书名' }
  return html(`<form class="query" role="search">
    ${picker('搜索范围', 'scope', scopes, initialValue({ options: scopes }))}
    <input type="text" name="keyword" autocomplete="off" enterkeyhint="search" aria-label="关键词" placeholder="${escape(options.placeholder ?? '搜索作品')}">
    ${iconButton('清空关键词', '×', 'clear')}
    <button class="primary" type="submit">搜索</button>
  </form>`)
}

export interface HistoryEntry {
  word: string
  scope: string
}

export function searchHistory(entries: readonly HistoryEntry[], scopes: Record<string, string>) {
  if (!entries.length)
    return html('')
  const items = entries.map(({ word, scope }, index) =>
    `<span><button type="button" data-history-index="${index}">${escape(scopes[scope])} · ${escape(word)}</button><button aria-label="删除 ${escape(word)}" type="button" data-remove="${index}">×</button></span>`)
  return html(`<div class="history">${toolbar([
    html('<b>最近搜索</b>'),
    button('清空记录', { action: 'forget' }),
  ])}<div class="row">${items.join('')}</div></div>`)
}

export function filterBar(groups: readonly FilterGroup[], values: Record<string, string>, sort?: FilterGroup, extra?: Slot) {
  const applied = groups.filter(group => values[group.key] !== initialValue(group))
  const summary = applied.map(({ key, options }) =>
    `<button class="chip" type="button" data-reset="${escape(key)}">${escape(options[values[key]])} ×</button>`)
  const tools = toolbar([
    sort && picker(sort.label, 'sort', sort.options, values.sort),
    extra,
    groups.length
      ? button(applied.length
          ? `筛选 · ${applied.length}`
          : '筛选', { action: 'filters' })
      : null,
  ])
  return html(`${tools}${summary.length
    ? `<div class="row summary">${summary.join('')}</div>`
    : ''}`)
}

export function filterSheet(groups: readonly FilterGroup[], values: Record<string, string>) {
  const fields = groups.map(group => field(group.label, choices(group.key, group.options, values[group.key])))
  return sheet('filters', '筛选条件', form(fields), [
    button('重置', { action: 'reset' }),
    html('<button type="button" class="primary" data-action="apply">应用筛选</button>'),
  ])
}

export const filterStyles = `
.query{display:flex;gap:4px;align-items:center;padding:5px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius)}
.query:focus-within{border-color:var(--accent)}
.query input{flex:1;min-width:0;border:0;background:none;color:var(--ink);outline:none;font:inherit;font-size:16px}
.query .picker{max-width:33%}
.query .picker select,.query .icon{background:none}
.query .icon{width:28px;color:var(--muted)}
.query .primary{padding:8px 12px}
.query input:placeholder-shown+.icon{visibility:hidden}
.history{margin-block:var(--gap);font-size:14px;max-height:30vh;overflow:auto}
.history .row span{display:flex;align-items:center;background:var(--soft);border-radius:20px;max-width:100%}
.history span button{padding:6px 10px;background:none}
.history span button:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.summary{gap:6px;margin-top:8px}
.summary button{font-size:13px;padding:5px 10px}
.library-head{position:sticky;top:0;z-index:2;background:var(--bg);padding:8px 0}
.library-head .tools{justify-content:flex-end}
.library-head .picker{margin-right:auto;max-width:50%}
.library-head .query+.tools,.library-head [data-filters]:not(:empty){margin-top:10px}
.library-head .history .tools{justify-content:space-between;margin-bottom:8px}
.library-stats:not([hidden]){display:flex;justify-content:space-between;align-items:center}
.library-stats button{background:none;padding:4px;color:var(--accent)}
`
