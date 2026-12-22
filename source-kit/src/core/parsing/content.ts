import type { Q, SourceContext } from '../../types/index.ts'

const CONTENT_NOTICE = /^(?:内容读取中(?:\.{3}请稍候)?|请完成验证|访问受限)$/

export function contentIsFailure(document: Q, text: string): boolean {
  return !text || CONTENT_NOTICE.test(text.replace(/<img\b[^>]*>/g, '').trim()) || document.findAll('title, h1').some(heading => CONTENT_NOTICE.test(heading.text()))
}

const CRLF = '\r\n'
const DOUBLE_CRLF = '\r\n\r\n'

const CONTENT_SKIP_TAGS = new Set([
  'script',
  'style',
  'nav',
  'footer',
  'header',
  'iframe',
  'noscript',
])
const RE_CONTENT_SKIP_CLASS = /\b(?:ad|ads|advert|nav|sidebar|footer|header|menu|toolbar)\b/i
const RE_CONTENT_AD_TEXT = /(?:收藏|永久|地址|网址|书签|请记住|最新|访问|发布)[^\n]{0,20}[a-z\d][-a-z\d]*\.[a-z]{2,}/i

/**
 * 判断一个元素是否应该在提取内容时被跳过，主要用于过滤掉不相关的导航、广告等元素
 * @param el 要检查的元素
 * @returns 如果元素应该被跳过则返回 `true`，否则返回 `false`
 */
function contentNodeShouldSkip(el: Element): boolean {
  const tag = el.tagName.toLowerCase()
  if (CONTENT_SKIP_TAGS.has(tag))
    return true
  if (tag === 'a' && el.getAttribute('href')?.startsWith('javascript:'))
    return true
  const cls = el.className?.toLowerCase() ?? ''
  if (RE_CONTENT_SKIP_CLASS.test(cls))
    return true
  return false
}

/**
 * 判断文本内容是否可能是广告，主要通过检测常见的广告关键词和 URL 模式来识别
 * @param text 要检查的文本内容
 * @returns 如果文本内容可能是广告则返回 `true`，否则返回 `false`
 */
function contentNodeTextIsAd(text: string): boolean {
  return text.length < 40 && RE_CONTENT_AD_TEXT.test(text)
}

interface ExtractContentOptions {
  /** 是否对内容进行净化，去除广告 */
  sanitize?: boolean
  /** `preserve` 通过段落和换行标签保留同行图。默认在每张图后换行。 */
  imageLayout?: 'newline' | 'preserve'
}

/**
 * 从HTML容器中提取文本内容，保留段落和换行结构，并将图片标签转换为特定格式的文本
 * @param container HTML容器，可以是 `Q` 对象或原生 `Element`
 * @param opts 提取内容的选项
 * @returns 提取后的纯文本内容，段落之间以双换行分隔，图片以特定格式表示
 */
export function extractContent(container: Q | Element, opts: ExtractContentOptions = { sanitize: false }): string {
  const el = 'raw' in container
    ? container.raw
    : container
  if (!el)
    return ''

  const parts: string[] = []

  function walk(parent: Element) {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType === 3) {
        const text = node.textContent?.trim()
        if (text && (!opts.sanitize || !contentNodeTextIsAd(text)))
          parts.push(text)
        continue
      }

      if (node.nodeType !== 1)
        continue

      const child = node as Element
      if (contentNodeShouldSkip(child))
        continue

      const tag = child.tagName.toLowerCase()

      if (tag === 'p') {
        const before = parts.length
        walk(child)
        if (parts.length > before)
          parts.push(DOUBLE_CRLF)
      }
      else if (tag === 'br') {
        parts.push(CRLF)
      }
      else if (tag === 'img') {
        const src = child.getAttribute('src') || child.getAttribute('data-src') || ''
        if (src) {
          parts.push(`<img src="${src}" />`)
          if (opts.imageLayout !== 'preserve')
            parts.push(CRLF)
        }
      }
      else {
        walk(child)
      }
    }
  }

  walk(el)

  return parts.join('').replace(/(\r\n){3,}/g, DOUBLE_CRLF).trim()
}

/** 提取正文并检查失败页与空内容。exclude 仅从副本移除匹配节点。 */
export function readContent(
  ctx: SourceContext,
  document: Q,
  container: Q | string,
  options: ExtractContentOptions & { exclude?: string } = {},
): string {
  const contentNode = typeof container === 'string'
    ? document.find(container)
    : container
  let element = contentNode.raw
  if (element && options.exclude) {
    element = element.cloneNode(true) as Element
    element.querySelectorAll(options.exclude).forEach(node => node.remove())
  }
  const text = extractContent(element ?? contentNode, options)
  ctx.require(!contentIsFailure(document, text), 'content.text')
  return text
}
