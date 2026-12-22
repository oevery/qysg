import type { Slot } from './fragment.ts'
import { meta } from './components.ts'
import { escape, html, render } from './fragment.ts'

export function input(options: {
  name: string
  type?: 'text' | 'url' | 'number'
  value?: string
  placeholder?: string
  required?: boolean
}) {
  const { name, type = 'text', value = '', placeholder = '', required } = options
  return html(`<input class="entry" type="${type}"${type === 'number'
    ? ' step="any"'
    : ''} name="${escape(name)}" value="${escape(value)}" placeholder="${escape(placeholder)}"${required ? ' required' : ''}>`)
}

/**
 * 半屏选择器。单项保留固定值，两三项使用分段按钮，更多使用下拉。
 * 独立的分段选择器使用不同 name，或各自放入独立 form，避免单选按钮互相取消。
 */
export function select(input: { name: string, label: string, options: Record<string, string>, value?: string, showSingle?: boolean }) {
  const entries = Object.entries(input.options)
  if (!entries.length)
    return html('')
  const name = escape(input.name)
  const label = escape(input.label)
  if (entries.length === 1) {
    const caption = input.showSingle
      ? escape(entries[0][1])
      : ''
    return html(`<input type="hidden" name="${name}" value="${escape(entries[0][0])}">${caption}`)
  }
  const value = entries.some(([key]) => key === input.value)
    ? input.value
    : entries[0][0]
  if (entries.length <= 3) {
    const buttons = entries.map(([key, title]) =>
      `<label><input type="radio" name="${name}" value="${escape(key)}"${key === value
        ? ' checked'
        : ''}><span>${escape(title)}</span></label>`)
    return html(`<div class="segments" role="radiogroup" aria-label="${label}">${buttons.join('')}</div>`)
  }
  const options = entries.map(([key, title]) =>
    `<option value="${escape(key)}"${key === value
      ? ' selected'
      : ''}>${escape(title)}</option>`)
  return html(`<label class="picker"><select name="${name}" aria-label="${label}">${options.join('')}</select></label>`)
}

export function toggle({ name, label, checked = false }: { name: string, label: string, checked?: boolean }) {
  return html(`<label class="toggle">${escape(label)}<input role="switch" type="checkbox" name="${escape(name)}"${checked ? ' checked' : ''}></label>`)
}

export function field(label: string, control: Slot, { hint, error = '' }: { hint?: string, error?: string } = {}) {
  return html(`<fieldset>${label
    ? `<legend>${escape(label)}</legend>`
    : ''}${render(control)}${hint
    ? meta(hint)
    : ''}<small role="alert">${escape(error)}</small></fieldset>`)
}

export const divider = () => html('<hr>')

/** 独立页面的表单容器。通过 elements 或 FormData 读取具名控件。 */
export function form(items: Slot) {
  return html(`<form class="fields" novalidate onsubmit="return false">${render(items)}</form>`)
}

export const formStyles = `
fieldset:disabled{opacity:.6}
.picker{position:relative;display:inline-flex;max-width:100%}
.picker select{appearance:none;-webkit-appearance:none;padding:5px 28px 5px 12px;min-height:36px;font-weight:600;border-radius:20px;max-width:100%}
.picker:after{content:"";position:absolute;right:12px;top:39%;width:5px;height:5px;border:solid var(--accent);border-width:0 2px 2px 0;transform:rotate(45deg);pointer-events:none}
.segments{display:flex;padding:3px;background:var(--soft);border-radius:14px;font-size:14px}
.segments label{position:relative;cursor:pointer;flex:1;text-align:center}
.segments input{position:absolute;opacity:0}
.segments span{display:block;padding:6px 12px;border-radius:11px;color:var(--muted)}
.segments input:checked+span{background:var(--bg);color:var(--accent);font-weight:600}
.segments input:focus-visible+span{outline:2px solid var(--accent)}
.fields{display:grid;gap:18px;margin:12px 0}
.fields fieldset{border:0;padding:0;min-width:0;margin:0}
.fields legend{font-weight:600;padding:0;margin-bottom:6px}
.fields small{margin-top:5px}
.fields [role=alert]{color:#ae351e}
@media(prefers-color-scheme:dark){.fields [role=alert]{color:#ff9981}}
.fields [role=alert]:empty{display:none}
.fields .entry{font:inherit;color:inherit;width:100%;box-sizing:border-box;padding:9px 12px;background:var(--bg);border:1px solid var(--line);border-radius:12px}
.fields .entry:focus{outline:2px solid var(--accent)}
.fields .entry[aria-invalid=true]{border-color:currentColor}
.fields .toggle{display:flex;align-items:center;justify-content:space-between;gap:12px;font-weight:600;cursor:pointer}
.fields [role=switch]{appearance:none;-webkit-appearance:none;background:var(--muted);border-radius:20px;width:46px;height:28px;flex:none;margin:0;cursor:pointer}
.fields [role=switch]:before{content:"";display:block;background:var(--bg);width:22px;height:22px;border-radius:50%;margin:3px}
.fields [role=switch]:checked{background:var(--accent)}
.fields [role=switch]:checked:before{transform:translateX(18px)}
.fields hr{width:100%;border:0;border-top:1px solid var(--line);margin:0}
.fields .segments span{padding-inline:4px}
.fields .segments label{min-width:0}
.fields button:disabled{cursor:default}
`
