import type { Q as Query } from '../types/html.ts'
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
    return Array.from(this.el.querySelectorAll(selector)).map(el => new Q(el))
  }

  text(): string {
    return this.el?.textContent?.trim() ?? ''
  }

  attr(name: string, ...fallbacks: string[]): string {
    for (const attribute of [name, ...fallbacks]) {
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

/** 包装 DOM 元素或解析 HTML 字符串。书源内优先使用 ctx.parsePage 以复用宿主 DOM。 */
export function q(input: string | Element, ownerDocument?: Document): Query {
  if (typeof input === 'string') {
    // eslint-disable-next-line no-restricted-globals -- q(html) 公开入口默认使用宿主 DOM，运行时传入独立文档。
    const div = (ownerDocument ?? document).createElement('div')
    div.innerHTML = input
    return new Q(div)
  }
  return new Q(input)
}

/**
 * 去除 HTML 文本中的 script 和 style 标签
 * @param html HTML 字符串
 * @returns 去除 script 和 style 标签后的 HTML 字符串
 */
export function sanitizeHtml(html: string): string {
  // 移除script标签
  let result = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
  // 移除style标签
  result = result.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
  return result
}
