import type { Slot } from './fragment.ts'
import { escape, html, render, text } from './fragment.ts'

export const title = (value: string) => html(`<h2>${escape(value)}</h2>`)
export const meta = (value: string) => html(`<small>${escape(value)}</small>`)
export const quote = (value: string) => html(`<blockquote>${escape(value)}</blockquote>`)
export const row = (items: Slot) => html(`<div class="row">${render(items)}</div>`)
export const card = (items: Slot) => html(`<div class="card">${render(items)}</div>`)
export const section = (label: string, items: Slot) => html(`<section>${title(label)}${render(items)}</section>`)

export const stack = (items: Slot) => html(`<div class="stack">${render(items)}</div>`)
export const paragraph = (value: string) => html(`<p>${escape(value)}</p>`)
export const badge = (value: string) => html(`<span class="badge">${escape(value)}</span>`)
export const empty = (message = '暂无内容') => html(`<p class="empty">${escape(message)}</p>`)
export const notice = (message: string) => html(`<small role="status">${escape(message)}</small>`)

/** 页面脚本通过 data-action 绑定事件。 */
export function button(label: string, { action, disabled = false }: { action: string, disabled?: boolean }) {
  return html(`<button type="button" data-action="${escape(action)}"${disabled ? ' disabled' : ''}>${escape(label)}</button>`)
}

function isWebUrl(url?: string): url is string {
  return !!url && /^https?:\/\//i.test(url)
}

export function link(label: string, url: string) {
  return isWebUrl(url)
    ? html(`<a href="${escape(url)}" style="text-decoration:none">${escape(label)}</a>`)
    : text(label)
}

export function image(url: string, alt = '') {
  return isWebUrl(url)
    ? html(`<img src="${escape(url)}" alt="${escape(alt)}">`)
    : text(alt)
}

export function avatar(url: string | undefined, name: string) {
  return isWebUrl(url)
    ? html(`<img class="avatar" src="${escape(url)}" alt="">`)
    : html(`<span class="avatar" aria-hidden="true">${escape(Array.from(name)[0] ?? '')}</span>`)
}

export function user(name: string, url?: string) {
  return row([
    isWebUrl(url)
      ? avatar(url, name)
      : null,
    text(name),
  ])
}

/** 短字段整体换行，超长内容允许在容器内折行。 */
export function inlineItem(value: string, url?: string, label?: string) {
  const prefix = label
    ? `<b>${escape(label)}</b>&ensp;`
    : ''
  return html(`<span style="display:inline-block;vertical-align:middle;max-width:100%;overflow-wrap:anywhere">${prefix}${link(value, url ?? '')}</span>`)
}

/** 单个文本或链接标签。 */
export const tag = (label: string, url?: string) => inlineItem(label, url)

export const componentStyles = `
button:disabled{opacity:.6}
a{color:var(--accent)}
small{display:block;color:var(--muted);font-size:13px}
h2,p{margin:6px 0}
h2{font-size:18px}
.card,blockquote{padding:var(--gap) 16px;border-radius:var(--radius);background:var(--soft);margin:12px 0}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
img{max-width:100%;border-radius:10px}
.avatar{display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:50%;object-fit:cover;background:var(--soft);color:var(--accent)}
.stack{display:grid;gap:8px;min-width:0}
.badge{font-size:12px;font-style:normal;color:var(--accent);margin-left:6px}
p{white-space:pre-wrap}
.empty{text-align:center;color:var(--muted)}
`
