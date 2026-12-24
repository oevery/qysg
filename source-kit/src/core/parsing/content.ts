import type { ContentFailure, ImageReference, Q, SourceContext } from '../../types/index.ts'
import type { ContentStats } from '../../types/runtime.ts'
import { q } from '../html.ts'
import { contentImage } from '../image.ts'
import { elementText, excludedNodes, paragraphTags, textWriter } from '../markup.ts'
import { now, profiles } from '../operation.ts'

const CONTENT_NOTICE = /^(?:内容读取中(?:\.{3}请稍候)?|请完成验证|访问受限)$/
const HEADINGS = 'title, h1'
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

export interface ExtractContentOptions {
  baseUrl?: string
  /** 可指定懒加载属性优先级。resolve 接收补全后的地址，返回 null 跳过图片。 */
  image?: false | {
    attributes?: string[]
    resolve?: (element: Element, src: string) => string | ImageReference | null
  }
  /** 排除匹配的后代及其子树。 */
  exclude?: string
  /** 类名过滤默认开启，短广告文本过滤沿用 sanitize。分别指定时以 filter 为准。 */
  filter?: { classes?: boolean, adText?: boolean }
  /** 保留段首全角空格，默认去掉缩进。 */
  indent?: 'trim' | 'preserve'
  /** 兼容旧选项，开启短广告文本过滤。 */
  sanitize?: boolean
  /** 默认在图后换行。preserve 保留同行关系，block 让插图独立成段。 */
  imageLayout?: 'newline' | 'preserve' | 'block'
}

function extractImage(element: Element, { image, baseUrl }: ExtractContentOptions) {
  if (image === false)
    return
  const attributes = image?.attributes ?? ['src', 'data-src']
  let src = ''
  for (const name of attributes) {
    src = element.getAttribute(name)?.trim() ?? ''
    if (src)
      break
  }
  if (!src || /["<>\r\n\t]|,\s*\{/.test(src))
    return
  if (baseUrl) {
    try {
      src = new URL(src, baseUrl).href
    }
    catch {
      return
    }
  }
  if (/^[a-z][\w+.-]*:/i.test(src) && !/^(?:https?:|dp:|data:image\/[\w.+-]+;base64,)/i.test(src))
    return
  const result = image?.resolve
    ? image.resolve(element, src)
    : src
  return result
    ? contentImage(result)
    : undefined
}

export function contentStats(): ContentStats {
  return {
    visited: 0,
    excluded: 0,
    skipped: 0,
    adText: 0,
    images: 0,
    clones: 0,
  }
}

function literalText(text: string) {
  return text.replace(/<img\b/gi, '＜img')
}

function hasPageNotice(headings: Q[], excluded?: Set<Element>) {
  return headings.some((heading) => {
    const node = heading.raw
    if (!node || !excluded?.size)
      return CONTENT_NOTICE.test(heading.text())
    for (let parent: Element | null = node; parent; parent = parent.parentElement) {
      if (excluded.has(parent))
        return false
    }
    return CONTENT_NOTICE.test(elementText(node, {}, excluded))
  })
}

function render(original: Element, options: ExtractContentOptions, stats?: ContentStats, document?: Q) {
  const profile = profiles.get(original.getRootNode())?.content
  const start = profile && now()
  stats ??= profile
  try {
    const { exclude, image } = options
    // 只在判断是否需要隔离时忽略引号内的值和列表分隔空白，实际匹配使用原选择器。
    const contextual = original.parentNode && exclude
      && (exclude.includes('\\') || /[\s>+~:]/.test(exclude.replace(/"[^"]*"|'[^']*'|\s*,\s*/g, '')))
    const cleanCopy = exclude && image && image.resolve
    const root = contextual || cleanCopy
      ? original.cloneNode(true) as Element
      : original
    const excluded = excludedNodes(root, exclude)
    if (stats && excluded)
      stats.excluded += excluded.size
    if (root !== original) {
      if (stats)
        stats.clones++
      if (cleanCopy)
        excluded?.forEach(node => node.remove())
    }
    let headings = document?.findAll(HEADINGS)
    // 独立解码片段和隔离副本都在原页之外。副本替代原容器，保留页面其他位置的提示。
    if (headings && !document?.raw?.contains(root)) {
      if (root !== original)
        headings = headings.filter(heading => !original.contains(heading.raw))
      const fragment = q(root)
      if (fragment.matches(HEADINGS))
        headings.push(fragment)
      headings.push(...fragment.findAll(HEADINGS))
    }
    const notice = headings && hasPageNotice(headings, excluded)
    return {
      text: renderNodes(root, options, excluded, stats),
      notice,
    }
  }
  finally {
    if (profile && start !== undefined) {
      profile.html++
      profile.ms += now() - start
    }
  }
}

function renderNodes(root: Element, options: ExtractContentOptions, excluded?: Set<Element>, stats?: ContentStats) {
  const writer = textWriter(CRLF)
  const filterClasses = options.filter?.classes ?? true
  const filterAds = options.filter?.adText ?? options.sanitize
  const hasResolver = options.image && options.image.resolve
  let inline = ''

  function flush() {
    // 先合并行内文字，再处理跨节点拼出的伪图片标记。
    const value = options.indent === 'preserve'
      ? inline.replace(/^[\t \r\n]+/, '').trimEnd()
      : inline.trim()
    if (value)
      writer.append(literalText(value))
    inline = ''
  }

  function walk(parent: Element) {
    const children = hasResolver
      ? Array.from(parent.childNodes)
      : parent.childNodes
    for (const node of children) {
      if (stats)
        stats.visited++
      if (node.nodeType === 3) {
        const text = node.textContent ?? ''
        const candidate = filterAds
          ? text.trim()
          : ''
        if (candidate && candidate.length < 40 && RE_CONTENT_AD_TEXT.test(candidate)) {
          if (stats)
            stats.adText++
          continue
        }
        inline += text
        continue
      }
      if (node.nodeType !== 1)
        continue
      const child = node as Element
      if (excluded?.has(child))
        continue
      const tag = child.tagName.toLowerCase()
      if (CONTENT_SKIP_TAGS.has(tag)
        || (filterClasses && RE_CONTENT_SKIP_CLASS.test(child.getAttribute('class') ?? ''))
        || (tag === 'a' && child.getAttribute('href')?.startsWith('javascript:'))) {
        if (stats)
          stats.skipped++
        continue
      }
      if (tag === 'br') {
        flush()
        writer.break(1)
      }
      else if (tag === 'img') {
        const image = extractImage(child, options)
        if (!image)
          continue
        if (stats)
          stats.images++
        flush()
        if (options.imageLayout === 'block')
          writer.break(2)
        writer.append(image)
        if (options.imageLayout !== 'preserve') {
          writer.break(options.imageLayout === 'block'
            ? 2
            : 1)
        }
      }
      else if (paragraphTags.has(tag)) {
        flush()
        writer.break(2)
        walk(child)
        flush()
        writer.break(2)
      }
      else {
        walk(child)
      }
    }
  }

  walk(root)
  flush()
  return writer.finish()
}

/** 仅提取。调用者可先清理站点前缀、决定是否回退，再调用 requireContent。 */
export function extractContent(container: Q | Element, options: ExtractContentOptions = {}): string {
  const root = 'raw' in container
    ? container.raw
    : container
  return root
    ? render(root, options).text
    : ''
}

function failure(text: string, pageNotice = false, root?: Element | null): ContentFailure | undefined {
  if (pageNotice)
    return 'page-notice'
  if (root === null)
    return 'container-missing'
  if (!text.trim()) {
    if (root && (root.textContent?.trim() || root.querySelector('img')))
      return 'empty-after-filter'
    return 'empty'
  }
  if (CONTENT_NOTICE.test(text.trim()) || (text.includes('<img') && CONTENT_NOTICE.test(text.replace(/<img\b[^>]*>/g, '').trim())))
    return 'notice'
}

export function contentIsFailure(document: Q, text: string): boolean {
  return failure(text, hasPageNotice(document.findAll(HEADINGS))) !== undefined
}

function checked(ctx: Pick<SourceContext, 'require'>, text: string, reason?: ContentFailure) {
  ctx.require(!reason, 'content.text', 'parse', undefined, reason)
  return text
}

/** 校验站点自行清理过的提取结果，保留原页面的失败提示判断。 */
export function requireContent(ctx: Pick<SourceContext, 'require'>, document: Q, text: string): string {
  return checked(ctx, text, failure(text, hasPageNotice(document.findAll(HEADINGS))))
}

/** 纯文本不解析 HTML。默认按原换行输出，paragraph 将连续换行归为段落。 */
export function readTextContent(ctx: Pick<SourceContext, 'require'>, input: string, options: { lineBreaks?: 'preserve' | 'paragraph' } = {}): string {
  const stats = profiles.get(ctx.require)?.content
  const start = stats && now()
  const text = literalText(input.trim())
  const content = options.lineBreaks === 'paragraph'
    ? text.replace(/[\r\n]+/g, DOUBLE_CRLF)
    : text.replace(/\r\n?|\n/g, CRLF)
  if (stats && start !== undefined) {
    stats.plain++
    stats.ms += now() - start
  }
  return checked(ctx, content, failure(content))
}

export function inspectContent(document: Q, container: Q | string, options: ExtractContentOptions, stats?: ContentStats) {
  const root = typeof container === 'string'
    ? document.find(container).raw
    : container.raw
  const { text, notice } = root
    ? render(root, options, stats, document)
    : {
        text: '',
        notice: hasPageNotice(document.findAll(HEADINGS)),
      }
  return {
    text,
    reason: failure(text, notice, root),
  }
}

/** 使用指定容器提取并校验。容器缺失、空内容及提示页均报告 content.text。 */
export function readContent(ctx: Pick<SourceContext, 'require'>, document: Q, container: Q | string, options: ExtractContentOptions = {}): string {
  const { text, reason } = inspectContent(document, container, options)
  return checked(ctx, text, reason)
}
