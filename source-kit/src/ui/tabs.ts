import type { Slot } from './fragment.ts'
import { escape, html, render } from './fragment.ts'

export interface Tab {
  id: string
  label: string
  content: Slot
}

/** 静态内容随页面生成。切换面板保留控件和事件，滚动策略由页面决定。 */
export function tabs(items: readonly Tab[], defaultTab?: string) {
  if (!items.length || items.some(item => !item.id.trim()) || new Set(items.map(item => item.id)).size !== items.length)
    throw new TypeError('tabs.id')
  const active = items.find(item => item.id === defaultTab) ?? items[0]
  const buttons = items.map(item =>
    `<button type="button" aria-pressed="${item === active}">${escape(item.label)}</button>`)
  const nav = items.length > 1
    ? `<nav>${buttons.join('')}</nav>`
    : ''
  const panels = items.map(item =>
    `<section data-tab="${escape(item.id)}"${item === active
      ? ''
      : ' hidden'}>${render(item.content)}</section>`)
  return html(`<div data-tabs>${nav}${panels.join('')}</div>`)
}

export const tabStyles = `
[data-tabs]>nav{display:flex;gap:4px;position:sticky;top:0;background:var(--bg);overflow:auto;border-radius:var(--radius);z-index:1;padding:4px}
[data-tabs] [data-tabs]>nav{position:static;z-index:auto}
[data-tabs]>nav button{flex:1 0 auto;background:none;color:var(--muted);font-size:15px}
[data-tabs]>nav [aria-pressed=true]{color:var(--accent);background:var(--soft);font-weight:600}
`

// 在作者脚本之后通知首次展示，动态页面此时已注册加载器。
export const tabScript = `
(() => {
  function notify(root, event) {
    for (const panel of root.querySelectorAll('[data-tab]')) {
      if (!panel.closest('[hidden]')) panel.dispatchEvent(new window.Event(event))
    }
  }
  function mount(root) {
    for (const group of root.querySelectorAll('[data-tabs]')) {
      if (group.dataset.boundTabs) continue
      group.dataset.boundTabs = '1'
      const panels = Array.from(group.children).filter(el => el.hasAttribute('data-tab'))
      const buttons = group.querySelectorAll(':scope > nav > button')
      let active = panels.findIndex(panel => !panel.hidden)
      buttons.forEach((button, index) => {
        button.onclick = () => {
          if (active === index) return
          notify(group, 'qysg:hide')
          panels[active].hidden = true
          buttons[active].setAttribute('aria-pressed', 'false')
          active = index
          panels[active].hidden = false
          button.setAttribute('aria-pressed', 'true')
          notify(group, 'qysg:show')
        }
      })
    }
    notify(root, 'qysg:show')
  }
  document.addEventListener('qysg:mount', event => mount(event.target))
  mount(document)
})()
`
