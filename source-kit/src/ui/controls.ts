import type { Slot } from './fragment.ts'
import { button } from './components.ts'
import { escape, html, render } from './fragment.ts'

export const grid = (items: Slot) => html(`<div class="grid">${render(items)}</div>`)
export const toolbar = (items: Slot) => html(`<div class="row tools">${render(items)}</div>`)
export const skeleton = (label = '加载中') => html(`<div class="skeleton" role="status" aria-label="${escape(label)}"></div>`)
export function errorState(message: string, action = 'retry') {
  return html(`<div class="empty" role="alert">${escape(message)} ${button('重试', { action })}</div>`)
}

export function chip(label: string, action: string, selected = false) {
  return html(`<button type="button" class="chip" data-action="${escape(action)}" aria-pressed="${selected}">${escape(label)}</button>`)
}

export function iconButton(label: string, icon: string, action: string) {
  return html(`<button type="button" class="icon" data-action="${escape(action)}" aria-label="${escape(label)}">${escape(icon)}</button>`)
}

export function textarea(name: string, value = '') {
  return html(`<textarea class="entry" name="${escape(name)}">${escape(value)}</textarea>`)
}

export function accordion(label: string, body: Slot) {
  return html(`<details><summary>${escape(label)}</summary>${render(body)}</details>`)
}

export function choices(name: string, options: Record<string, string>, selected: string | readonly string[]) {
  const multi = typeof selected !== 'string'
  const items = Object.entries(options).map(([key, label]) => {
    const active = multi
      ? selected.includes(key)
      : selected === key
    return `<label><input type="${multi ? 'checkbox' : 'radio'}" name="${escape(name)}" value="${escape(key)}"${active ? ' checked' : ''}><span>${escape(label)}</span></label>`
  })
  return html(`<div class="row choices">${items.join('')}</div>`)
}

export function dialog(id: string, label: string, body: Slot, footer?: Slot) {
  return html(`<dialog class="prompt" id="${escape(id)}" aria-label="${escape(label)}">
    <strong>${escape(label)}</strong>${render(body)}
    <form method="dialog" class="row tools">${render(footer)}<button>关闭</button></form>
  </dialog>`)
}

export function actionSheet(id: string, label: string, items: readonly { value: string, label: string }[]) {
  const buttons = items.map(item => `<button value="${escape(item.value)}">${escape(item.label)}</button>`)
  return sheet(id, label, html(`<form method="dialog" class="stack">${buttons.join('')}</form>`))
}

export function sheet(id: string, label: string, body: Slot, footer?: Slot) {
  return html(`<dialog class="sheet" id="${escape(id)}" aria-label="${escape(label)}">
    <header class="row tools"><b>${escape(label)}</b><form method="dialog"><button aria-label="关闭">×</button></form></header>
    <div class="sheet-body">${render(body)}</div>
    ${footer
      ? `<footer class="row tools">${render(footer)}</footer>`
      : ''}
  </dialog>`)
}

export function toast(message: string) {
  const el = document.createElement('div')
  el.className = 'toast'
  el.setAttribute('role', 'status')
  el.textContent = message
  document.querySelector('.toast')?.remove()
  document.body.append(el)
  setTimeout(() => el.remove(), 2400)
}

export const controlStyles = `
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,145px),1fr));gap:var(--gap)}
.tools{justify-content:space-between;gap:8px}
.icon{width:40px;height:40px;padding:0;font-size:20px}
.choices{gap:8px}
.choices input{position:absolute;opacity:0;width:1px}
.choices span,.chip{display:inline-block;border-radius:24px;padding:7px 14px;background:var(--soft);color:var(--ink);font-size:14px;cursor:pointer}
.choices input:checked+span,.chip[aria-pressed=true],button.primary{background:var(--accent);color:var(--bg);font-weight:600}
.choices input:focus-visible+span{outline:2px solid var(--accent)}
.sheet{box-sizing:border-box;padding:0;border:0;border-radius:22px 22px 0 0;margin:auto auto 0;width:100%;max-width:640px;max-height:88vh;max-height:88dvh;color:var(--ink);background:var(--bg)}
.sheet[open]{display:flex;flex-direction:column}
.prompt{box-sizing:border-box;width:min(90%,380px);border:0;border-radius:var(--radius);background:var(--surface);color:var(--ink);padding:20px}
.prompt form{margin-top:var(--gap);justify-content:flex-end}
.prompt::backdrop,.sheet::backdrop{background:#0007}
body:has(.sheet[open]){overflow:hidden}
.sheet>header,.sheet>footer,.sheet-body{padding:var(--gap) 18px}
.sheet-body{overflow:auto;overscroll-behavior:contain}
.sheet>footer{border-top:1px solid var(--line);padding-bottom:calc(var(--gap) + env(safe-area-inset-bottom))}
.sheet>footer button{min-height:44px}
.sheet>footer .primary{flex:1}
.toast{position:fixed;bottom:calc(24px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);background:var(--ink);color:var(--bg);border-radius:20px;font-size:14px;padding:9px 16px;z-index:10;width:max-content;max-width:80%}
.skeleton{height:110px;background:linear-gradient(105deg,var(--soft) 35%,var(--line),var(--soft) 65%);background-size:250% 100%;border-radius:var(--radius)}
@media(prefers-reduced-motion:no-preference){.skeleton{animation:pulse 1.4s linear infinite}@keyframes pulse{to{background-position:-170% 0}}.sheet[open]{animation:rise .18s ease-out}@keyframes rise{from{transform:translateY(32px);opacity:0}}}
`
