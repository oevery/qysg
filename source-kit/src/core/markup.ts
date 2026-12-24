import type { TextOptions } from '../types/html.ts'

export const paragraphTags = new Set([
  'p',
  'div',
  'section',
  'article',
  'blockquote',
  'li',
  'pre',
  'figure',
  'figcaption',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
])

export function excludedNodes(root: Element, selector?: string) {
  return selector
    ? new Set(root.querySelectorAll(selector))
    : undefined
}

/** 遇到真实输出时才提交换行，忽略 HTML 缩进产生的空段。 */
export function textWriter(line: string) {
  const parts: string[] = []
  let pending = 0
  return {
    break(count: 1 | 2) {
      pending = Math.min(2, pending + count)
    },
    append(value: string) {
      if (!value)
        return
      if (parts.length && pending)
        parts.push(line.repeat(pending))
      pending = 0
      parts.push(value)
    },
    finish() {
      return parts.join('')
    },
  }
}

export function elementText(root: Element, options: TextOptions, excluded = excludedNodes(root, options.exclude)) {
  const paragraphs = options.layout === 'paragraphs'
  const writer = textWriter('\n')
  let inline = ''
  function boundary(count: 1 | 2) {
    writer.append(inline.trim())
    inline = ''
    writer.break(count)
  }
  function visit(parent: Element) {
    for (const node of parent.childNodes) {
      if (node.nodeType === 3) {
        inline += node.textContent ?? ''
        continue
      }
      const child = node as Element
      if (node.nodeType !== 1 || excluded?.has(child))
        continue
      const tag = child.tagName.toLowerCase()
      if (paragraphs && tag === 'br') {
        boundary(1)
        continue
      }
      const block = paragraphs && paragraphTags.has(tag)
      if (block)
        boundary(2)
      visit(child)
      if (block)
        boundary(2)
    }
  }
  visit(root)
  writer.append(inline.trim())
  return writer.finish()
}
