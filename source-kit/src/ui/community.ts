import type { Slot } from './fragment.ts'
import type { UiPageOptions } from './page.ts'
import { button, empty } from './components.ts'
import { select } from './form.ts'
import { html } from './fragment.ts'
import { page } from './page.ts'
import { tabs } from './tabs.ts'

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

/**
 * 声明 content 即为自定义面板，空值也会保留。静态列表用 comments。
 * 动态列表可传 sorts，键为加载参数，值为显示名称，首项为默认排序。
 */
export type CommentTab = {
  /** book、chapter、paragraph 自带中文名称。其他 id 可指定 label。 */
  id: string
  label?: string
  header?: Slot
  footer?: Slot
} & (
  | { content: Slot, comments?: never, sorts?: never }
  | { comments: CommentItem[], content?: never, sorts?: never }
  | { sorts?: Record<string, string>, content?: never, comments?: never }
)

export interface CommunityPageOptions extends UiPageOptions {
  tabs: readonly CommentTab[]
  defaultTab?: string
}

const styles = `
body{padding:8px 12px 24px;background:color-mix(in srgb,var(--soft) 42%,var(--bg))}
[data-tab]>h2{font-size:15px;line-height:1.45;margin:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
article{--indent:42px;border:1px solid var(--line);background:var(--bg);border-radius:14px;margin:8px 0;padding:10px 12px;font:15px/1.55 system-ui}
article p{margin:4px 0 0}
article button{background:none;padding:6px 0;font-weight:600}
article .row>div{flex:1;min-width:5em;display:flex;align-items:baseline;gap:0 8px;flex-wrap:wrap}
article small{font-size:12px}
article>:not(.row){margin-left:var(--indent)}
.toolbar{margin:8px 0;border:none;min-width:0;padding:0;justify-content:space-between;font-size:15px}
.more{display:block;margin:10px auto}.more[hidden]{display:none}
article .avatar{width:32px;height:32px}
.responses article{--indent:36px;font-size:14px;margin:6px 0 0;padding:8px 0 0;border:0;border-radius:0;border-top:1px solid var(--line)}
.responses .avatar{width:26px;height:26px}
.photos img{max-height:130px;max-width:46%;margin-right:6px;cursor:zoom-in}
dialog{border:0;background:var(--bg);color:var(--ink);max-width:90vw;padding:10px}dialog img{max-height:75vh;display:block}
dialog::backdrop{background:#000b}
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
  if (avatar) img.className = 'avatar'
  else {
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
    name.append(node('span', item.badge, 'badge'))
  const profile = node('div')
  profile.append(name)
  if (item.createdAt)
    profile.append(node('small', item.createdAt))
  line.append(photo(item.avatar, true) || node('span', Array.from(item.author)[0], 'avatar'), profile)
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
  const toolbar = host.querySelector('fieldset')
  const count = toolbar?.querySelector('b')
  const sort = toolbar?.form.elements.namedItem('sort')
  const list = node('div')
  const more = control('加载中…', load)
  more.className = 'more'
  let page = 1
  async function load() {
    more.disabled = true
    more.hidden = false
    more.textContent = '加载中…'
    if (toolbar) toolbar.disabled = true
    try {
      const result = tab.comments
        ? { items: tab.comments, total: tab.comments.length }
        : await window.loadComments({ id: tab.id, sort: sort?.value, page, parent })
      const items = result.items.map(item => comment(item, tab, !!parent))
      list.append(...items)
      if (count)
        count.textContent = result.total == null ? '全部评论' : '全部评论 · ' + result.total
      if (!items.length && page === 1)
        list.insertAdjacentHTML('beforeend', ${JSON.stringify(empty('暂无评论'))})
      more.hidden = !result.more || !items.length
      more.textContent = '加载更多'
      page++
    }
    catch {
      more.textContent = '加载失败，点击重试'
    }
    finally {
      more.disabled = false
      if (toolbar) toolbar.disabled = false
    }
  }
  if (toolbar) {
    toolbar.onchange = () => {
      page = 1
      count.textContent = ''
      list.replaceChildren()
      load()
    }
  }
  host.append(list, more)
  load()
}
for (const panel of document.querySelectorAll('[data-community] > [data-tabs] > [data-tab]')) {
  let offset = panel.hidden ? 0 : undefined
  panel.addEventListener('qysg:hide', () => { offset = window.scrollY })
  panel.addEventListener('qysg:show', () => {
    if (offset !== undefined) window.scrollTo(0, offset)
  })
}
for (const host of document.querySelectorAll('[data-comments]')) {
  const tab = data[host.dataset.comments]
  host.closest('[data-tab]').addEventListener('qysg:show', () => listing(tab, host), { once: true })
}
const preview = document.querySelector('#preview')
preview.onclick = () => preview.close()
`

const labels: Record<string, string> = { book: '书评', chapter: '章评', paragraph: '段评' }

/**
 * 按入口组合评论或自定义 Tab。动态页由作者 script 定义
 * window.loadComments({ id, sort, page, parent })，返回 { items: CommentItem[], total?, more? }。
 * parent 是展开回复时的评论 ID。分页从 1 开始，加载异常可重试。
 */
export function communityPage(options: CommunityPageOptions) {
  const panels = options.tabs.map((tab, index) => {
    let content = tab.content
    if (!Object.hasOwn(tab, 'content')) {
      const picker = tab.sorts
        ? select({ name: 'sort', label: '排序', options: tab.sorts })
        : ''
      const toolbar = html(`<form><fieldset class="row toolbar"><b></b>${picker}</fieldset></form>`)
      content = html(`<div data-comments="${index}">${toolbar}</div>`)
    }
    return {
      id: tab.id,
      label: tab.label ?? (Object.hasOwn(labels, tab.id)
        ? labels[tab.id]
        : tab.id),
      content: [tab.header, content, tab.footer],
    }
  })
  const data = options.tabs.map(({ id, comments }) => ({ id, comments }))
  const input = JSON.stringify(data).replace(/</g, '\\u003c')
  return page({
    ...options,
    body: [
      html(`<main data-community>${tabs(panels, options.defaultTab)}</main>`),
      html(`<dialog id="preview">${button('关闭', { action: 'close' })}<img alt="评论大图"></dialog>`),
    ],
    styles: styles + (options.styles ?? ''),
    script: `${options.script ?? ''}\n;(() => { const data=${input};${client} })()`,
  })
}
