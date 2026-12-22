/** 已转义的组件输出，供页面插槽组合。 */
export type Fragment = string & { readonly __html: unique symbol }
export type Slot = Fragment | Fragment[]
export function escape(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}
export function render(slot?: Slot | null) {
  return Array.isArray(slot)
    ? slot.join('')
    : slot || ''
}

/** 原样插入可信 HTML。站点文本请用 text()。 */
export const html = (trusted: string) => trusted as Fragment
export const text = (value: string) => html(escape(value))
export const title = (value: string) => html(`<h2>${escape(value)}</h2>`)
export const meta = (value: string) => html(`<small>${escape(value)}</small>`)
export const quote = (value: string) => html(`<blockquote>${escape(value)}</blockquote>`)
export const row = (items: Slot) => html(`<div class="row">${render(items)}</div>`)
export const card = (items: Slot) => html(`<div class="card">${render(items)}</div>`)
export const section = (label: string, items: Slot) => html(`<section>${title(label)}${render(items)}</section>`)

/** 半屏按钮由页面 script 根据 data-action 绑定。 */
export const button = (label: string, id: string, disabled = false) => html(`<button type="button" data-action="${escape(id)}"${disabled ? ' disabled' : ''}>${escape(label)}</button>`)
export function link(label: string, url: string) {
  return /^https?:\/\//i.test(url)
    ? html(`<a href="${escape(url)}" style="text-decoration:none">${escape(label)}</a>`)
    : text(label)
}
export function image(url: string, alt = '') {
  return /^https?:\/\//i.test(url)
    ? html(`<img src="${escape(url)}" alt="${escape(alt)}">`)
    : text(alt)
}
export function user(name: string, avatar?: string) {
  return row([
    avatar
      ? image(avatar, name)
      : text(''),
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

/** 半屏选择器。少于两项时隐藏，两三项使用分段按钮，更多使用下拉。监听 change 获取值。 */
export function select(input: { name: string, label: string, options: Record<string, string>, value?: string }) {
  const entries = Object.entries(input.options)
  if (entries.length < 2)
    return html('')
  const name = escape(input.name)
  const label = escape(input.label)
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

/** 普通半屏与评论页面共用的展示选项。 */
export interface UiPageOptions {
  title: string
  header?: Slot | null
  footer?: Slot | null
  /** 仅接受作者代码。脚本在独立半屏运行，无法访问书源闭包。 */
  script?: string
  styles?: string
}

/** 独立半屏文档，默认跟随系统明暗模式。 */
export function page(options: UiPageOptions & { body: Slot }) {
  const { title, header, body, footer, styles = '', script = '' } = options
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title><style>
:root{color-scheme:light dark;--ink:#20312e;--muted:#62746e;--bg:#fff;--line:#e3ebe8;--accent:#10695a;--soft:#eaf5f1}
@media(prefers-color-scheme:dark){:root{--ink:#edf5f1;--muted:#a6bab3;--bg:#151d1d;--line:#30403c;--accent:#7ed7bb;--soft:#203730}}
body{margin:auto;max-width:700px;padding:12px 18px 32px;background:var(--bg);color:var(--ink);font:16px/1.7 system-ui;overflow-wrap:anywhere}
button,select{font:inherit;font-size:14px;color:var(--accent);background:var(--soft);border:0;border-radius:12px;padding:8px 14px;cursor:pointer}
button:disabled,fieldset:disabled{opacity:.6}
.picker{position:relative;display:inline-flex;max-width:100%}
.picker select{appearance:none;-webkit-appearance:none;padding:5px 28px 5px 12px;min-height:36px;font-weight:600;border-radius:20px;max-width:100%}
.picker:after{content:"";position:absolute;right:12px;top:39%;width:5px;height:5px;border:solid var(--accent);border-width:0 2px 2px 0;transform:rotate(45deg);pointer-events:none}
.segments{display:flex;padding:3px;background:var(--soft);border-radius:14px;font-size:14px}
.segments label{position:relative;cursor:pointer;flex:1;text-align:center}
.segments input{position:absolute;opacity:0}
.segments span{display:block;padding:6px 12px;border-radius:11px;color:var(--muted)}
.segments input:checked+span{background:var(--bg);color:var(--accent);font-weight:600}
.segments input:focus-visible+span{outline:2px solid var(--accent)}
a{color:var(--accent)}small{display:block;color:var(--muted);font-size:13px}
h2,p{margin:6px 0}h2{font-size:18px}.card,blockquote{padding:13px 16px;border-radius:14px;background:var(--soft);margin:12px 0}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}img{max-width:100%;border-radius:10px}.row img{width:40px;height:40px;border-radius:50%;object-fit:cover}
${styles}</style></head><body>${render(header)}${render(body)}${render(footer)}
<script type="text/javascript">${script.replace(/<\/script/gi, '<\\/script')}<${'/script'}></body></html>`
}
