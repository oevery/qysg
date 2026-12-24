import type { PageQuery as Query, TextOptions } from '../types/html.ts'
import type { RuntimeProfile } from '../types/runtime.ts'
import { elementText } from './markup.ts'
import { profiles } from './operation.ts'
import { resolveUrl } from './url.ts'

export class Q implements Query {
  private el: Element | null

  constructor(el: Element | null) {
    this.el = el
  }

  find(selector: string): Query {
    return new Q(this.el?.querySelector(selector) ?? null)
  }

  findAll(selector: string): Query[] {
    if (!this.el)
      return []
    return Array.from(this.el.querySelectorAll(selector), el => new Q(el))
  }

  text(options?: TextOptions): string {
    if (this.el && (options?.exclude || options?.layout === 'paragraphs'))
      return elementText(this.el, options)
    return this.el?.textContent?.trim() ?? ''
  }

  ownText(): string {
    if (!this.el)
      return ''
    let text = ''
    for (const node of this.el.childNodes) {
      if (node.nodeType === 3)
        text += node.textContent ?? ''
    }
    return text.trim()
  }

  meta(name: string): string {
    if (!this.el)
      return ''
    for (const meta of this.el.getElementsByTagName('meta')) {
      if (meta.getAttribute('property') === name || meta.getAttribute('name') === name)
        return meta.getAttribute('content') ?? ''
    }
    return ''
  }

  matches(selector: string): boolean {
    return this.el?.matches(selector) ?? false
  }

  closest(selector: string): Query {
    return new Q(this.el?.closest(selector) ?? null)
  }

  clone(): Query {
    if (!this.el)
      return new Q(null)
    const copy = this.el.cloneNode(true) as Element
    const profile = profiles.get(this.el.getRootNode())
    if (profile) {
      profile.dom.clones++
      profiles.set(copy, profile)
    }
    return new Q(copy)
  }

  attr(name: string, ...fallbacks: string[]): string {
    const primary = this.el?.getAttribute(name)
    if (primary)
      return primary
    for (const attribute of fallbacks) {
      const value = this.el?.getAttribute(attribute)
      if (value)
        return value
    }
    return ''
  }

  url(baseUrl: string, name = 'href', ...fallbacks: string[]): string {
    return resolveUrl(baseUrl, this.attr(name, ...fallbacks))
  }

  exists(): boolean {
    return this.el !== null
  }

  html(): string {
    return this.el?.innerHTML ?? ''
  }

  get raw(): Element | null {
    return this.el
  }
}

function htmlRoot(input: string, host: Document) {
  const root = host.createElement('div')
  root.innerHTML = input
  return root
}

function removeScripts(root: Element | DocumentFragment, selector: string) {
  for (const node of root.querySelectorAll(selector)) {
    if (node.localName === 'template') {
      const { content } = node as HTMLTemplateElement
      if (content)
        removeScripts(content, selector)
    }
    else {
      node.remove()
    }
  }
}

/** 包装 DOM 元素或解析 HTML 字符串。书源内优先使用 ctx.parsePage 以复用宿主 DOM。 */
export function q(input: string | Element, ownerDocument?: Document): Query {
  if (typeof input === 'string') {
    // eslint-disable-next-line no-restricted-globals -- q(html) 公开入口默认使用宿主 DOM，运行时传入独立文档。
    return new Q(htmlRoot(input, ownerDocument ?? document))
  }
  return new Q(input)
}

/** 在宿主的脱离文档中解析，按实际 DOM 边界清理脚本和样式。 */
export function parseHtml(html: string, ownerDocument?: Document, profile?: RuntimeProfile): Query {
  // eslint-disable-next-line no-restricted-globals -- App 提供宿主 document，Node 传入独立文档。
  const host = ownerDocument ?? document
  const inert = host.createElement('template').content?.ownerDocument ?? host
  const root = htmlRoot(html, inert)
  if (/<(?:script|style)\b/i.test(html)) {
    const selector = /<template\b/i.test(html)
      ? 'script, style, template'
      : 'script, style'
    removeScripts(root, selector)
  }
  if (profile)
    profiles.set(root, profile)
  return new Q(root)
}

/** 无 DOM 时对原始字符串执行有限的 script/style 清理。 */
export function sanitizeHtml(html: string): string {
  return html.replace(/<(script|style)(?=[\s/>])[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
}
