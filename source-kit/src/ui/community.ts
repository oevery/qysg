import type { Slot, UiPageOptions } from './page.ts'
import { html, page, render, select } from './page.ts'

export interface CommentItem {
  id: string
  author: string
  avatar?: string
  badge?: string
  createdAt?: string
  content: string
  images?: string[]
  likes?: number
  /** 动态评论可按总数加载缺少的回复。静态评论只展示 replies 中已有的内容。 */
  replyCount?: number
  replies?: CommentItem[]
}

export interface CommentTab {
  /** book、chapter、paragraph 自带中文名称。其他 id 可指定 label。 */
  id: string
  label?: string
  header?: Slot
  footer?: Slot
  /** 传入静态评论或自定义内容时，无需加载器。 */
  comments?: CommentItem[]
  content?: Slot
  /** 键传给加载器，值为显示名称。首项为默认排序，只有一项时隐藏控件。 */
  sorts?: Record<string, string>
}

export interface CommunityOptions extends UiPageOptions {
  tabs: CommentTab[]
  defaultTab?: string
}

const styles = `
body{padding:8px 12px 24px;background:color-mix(in srgb,var(--soft) 42%,var(--bg))}
nav{display:flex;gap:4px;position:sticky;top:0;background:var(--bg);overflow:auto;border-radius:15px;z-index:1;padding:4px}
nav:empty{display:none}
nav button{flex:1 0 auto;background:none;color:var(--muted);font-size:15px}
nav [aria-pressed=true]{color:var(--accent);background:var(--soft);font-weight:600}
#lists>section>h2{font-size:15px;line-height:1.45;margin:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
article{--indent:42px;border:1px solid var(--line);background:var(--bg);border-radius:14px;margin:8px 0;padding:10px 12px;font:15px/1.55 system-ui}
article p{white-space:pre-wrap;margin:4px 0 0}
article button{background:none;padding:6px 0;font-weight:600}
article .row>div{flex:1;min-width:5em;display:flex;align-items:baseline;gap:0 8px;flex-wrap:wrap}
article small{font-size:12px}
article>:not(.row){margin-left:var(--indent)}
.toolbar{margin:8px 0;border:none;min-width:0;padding:0;justify-content:space-between;font-size:15px}
.more{display:block;margin:10px auto}.more[hidden]{display:none}
.face{display:grid;place-items:center;border-radius:50%;background:var(--soft);color:var(--accent)}
article .face,article .row img{width:32px;height:32px}
.responses article{--indent:36px;font-size:14px;margin:6px 0 0;padding:8px 0 0;border:0;border-radius:0;border-top:1px solid var(--line)}
.responses .face,.responses .row img{width:26px;height:26px}
.photos img{max-height:130px;max-width:46%;margin-right:6px;cursor:zoom-in}
dialog{border:0;background:var(--bg);color:var(--ink);max-width:90vw;padding:10px}dialog img{max-height:75vh;display:block}
dialog::backdrop{background:#000b}em{font-size:12px;font-style:normal;color:var(--accent);margin-left:6px}
`

// 此脚本在 App 的另一个 WebView 运行。评论字段只经 DOM 文本节点和图片 URL 进入页面。
const client = `
function node(tag, value, cls) {
  const el = document.createElement(tag)
  if (value != null)
    el.textContent = value
  if (cls)
    el.className = cls
  return el
}
function control(label, fn) {
  const el = node('button', label)
  el.onclick = fn
  return el
}
function photo(url, avatar) {
  if (!url)
    return
  let src
  try { src = new URL(url, location.href) }
  catch { return }
  if (!['http:', 'https:'].includes(src.protocol))
    return
  const img = node('img')
  img.alt = avatar ? '' : '评论图片'
  img.loading = 'lazy'
  img.onerror = () => img.remove()
  img.src = src.href
  if (!avatar) {
    img.onclick = () => {
      const modal = document.querySelector('#preview')
      modal.querySelector('img').src = img.src
      modal.showModal()
    }
  }
  return img
}
function comment(item, tab, reply) {
  const article = node('article')
  const line = node('div', null, 'row')
  const name = node('b', item.author)
  if (item.badge)
    name.append(node('em', item.badge))
  const profile = node('div')
  profile.append(name)
  if (item.createdAt)
    profile.append(node('small', item.createdAt))
  line.append(photo(item.avatar, true) || node('span', item.author.slice(0, 1), 'face'), profile)
  if (item.likes != null)
    line.append(node('small', \`♡ \${item.likes}\`))
  const body = node('p', item.content)
  article.append(line, body)
  if (item.content.length > 160) {
    const toggle = () => {
      body.textContent = body.textContent === item.content ? \`\${item.content.slice(0, 150)}…\` : item.content
      fold.textContent = body.textContent === item.content ? '收起' : '展开全文'
    }
    const fold = control('', toggle)
    toggle()
    article.append(fold)
  }
  if (item.images?.length) {
    const photos = node('div', null, 'photos')
    for (const url of item.images) {
      const img = photo(url, false)
      if (img)
        photos.append(img)
    }
    article.append(photos)
  }
  const included = item.replies?.length ?? 0
  const count = tab.comments ? included : item.replyCount || included
  if (!reply && count) {
    const responses = node('div', null, 'responses')
    responses.hidden = true
    const label = \`展开 \${count} 条回复\`
    const toggle = control(label, () => {
      responses.hidden = !responses.hidden
      toggle.textContent = responses.hidden ? label : '收起回复'
      toggle.setAttribute('aria-expanded', String(!responses.hidden))
      if (!responses.childElementCount) {
        if (included >= count)
          responses.append(...item.replies.map(child => comment(child, tab, true)))
        else
          listing(tab, responses, item.id)
      }
    })
    article.append(toggle, responses)
  }
  return article
}
function listing(tab, host, parent) {
  const toolbar = node('fieldset', null, 'row toolbar')
  const count = node('b')
  toolbar.append(count)
  if (!parent && tab.picker)
    toolbar.insertAdjacentHTML('beforeend', tab.picker)
  const list = node('div')
  const more = control('加载中…', load)
  more.className = 'more'
  let page = 1
  const sort = () => toolbar.querySelector('select, input:checked')?.value ?? tab.defaultSort
  async function load() {
    more.disabled = true
    more.hidden = false
    more.textContent = '加载中…'
    toolbar.disabled = true
    try {
      const result = tab.comments
        ? { items: tab.comments, total: tab.comments.length }
        : await window.loadComments({ id: tab.id, sort: parent ? undefined : sort(), page, parent })
      const items = result.items.map(item => comment(item, tab, !!parent))
      list.append(...items)
      if (!parent)
        count.textContent = result.total == null ? '全部评论' : '全部评论 · ' + result.total
      if (!items.length && page === 1)
        list.append(node('p', '暂无评论'))
      more.hidden = !result.more || !items.length
      more.textContent = '加载更多'
      page++
    }
    catch {
      more.textContent = '加载失败，点击重试'
    }
    finally {
      more.disabled = false
      toolbar.disabled = false
    }
  }
  toolbar.onchange = () => {
    page = 1
    count.textContent = ''
    list.replaceChildren()
    load()
  }
  if (!parent)
    host.append(toolbar)
  host.append(list, more)
  load()
}
const nav = document.getElementById('ranges')
const root = document.getElementById('lists')
const names = { book: '书评', chapter: '章评', paragraph: '段评' }
let active
function activate(tab) {
  if (active === tab)
    return
  if (active)
    active.offset = window.scrollY
  active = tab
  for (const other of tabs) {
    other.button.setAttribute('aria-pressed', String(other === tab))
    other.panel.hidden = other !== tab
  }
  if (!tab.loaded) {
    const host = node('div')
    tab.panel.innerHTML = tab.header
    tab.panel.append(host)
    if (tab.content != null)
      host.innerHTML = tab.content
    else
      listing(tab, host)
    tab.panel.insertAdjacentHTML('beforeend', tab.footer)
    tab.loaded = true
  }
  window.scrollTo(0, tab.offset || 0)
}
for (const tab of tabs) {
  tab.button = control(tab.label || names[tab.id] || tab.id, () => activate(tab))
  tab.panel = node('section')
  if (tabs.length > 1)
    nav.append(tab.button)
  root.append(tab.panel)
}
const preview = document.querySelector('#preview')
preview.onclick = () => preview.close()
activate(tabs.find(tab => tab.id === initial) || tabs[0])
`

/**
 * 按入口组合评论或自定义 Tab。动态页由作者 script 定义
 * window.loadComments({ id, sort, page, parent })，返回 { items: CommentItem[], total?, more? }。
 * parent 是展开回复时的评论 ID。分页从 1 开始，加载异常可重试。
 */
export function communityPage(options: CommunityOptions) {
  if (!options.tabs.length || options.tabs.some(tab => !tab.id.trim()) || new Set(options.tabs.map(tab => tab.id)).size !== options.tabs.length)
    throw new TypeError('community.tabs')
  const tabs = options.tabs.map(({ sorts, ...tab }) => ({
    ...tab,
    defaultSort: sorts && Object.keys(sorts)[0],
    picker: sorts && !tab.comments && tab.content == null
      ? select({ name: `sort-${tab.id}`, label: '排序', options: sorts })
      : undefined,
    header: render(tab.header),
    footer: render(tab.footer),
    content: tab.content == null
      ? undefined
      : render(tab.content),
  }))
  const input = JSON.stringify([tabs, options.defaultTab]).replace(/</g, '\\u003c')
  return page({
    ...options,
    body: html('<nav id="ranges"></nav><main id="lists"></main><dialog id="preview"><button>关闭</button><img alt="评论大图"></dialog>'),
    styles: styles + (options.styles ?? ''),
    script: `${options.script ?? ''}\n;(() => { const [tabs,initial]=${input};${client} })()`,
  })
}
