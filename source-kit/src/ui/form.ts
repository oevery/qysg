import type { Slot } from './page.ts'
import { escape, html, meta, render } from './page.ts'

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

export function toggle(name: string, label: string, checked = false) {
  return html(`<label class="toggle">${escape(label)}<input role="switch" type="checkbox" name="${escape(name)}"${checked ? ' checked' : ''}></label>`)
}

export function field(label: string, control: Slot, hint?: string, error = '') {
  return html(`<fieldset>${label
    ? `<legend>${escape(label)}</legend>`
    : ''}${render(control)}${hint
    ? meta(hint)
    : ''}<small role="alert">${escape(error)}</small></fieldset>`)
}

export const divider = () => html('<hr>')
export const notice = (message: string) => html(`<small role="status">${escape(message)}</small>`)

/** 独立页面的表单容器。通过 elements 或 FormData 读取具名控件。 */
export function form(items: Slot) {
  return html(`<form class="fields" novalidate onsubmit="return false">${render(items)}</form>`)
}

export const formStyles = `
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
