import { contentImage } from '../core/image.ts'
import { cleanText } from '../core/text.ts'

import { escape, formatDateTime, formatMeta, formatWordCount, isValidCount } from './format.ts'

function inlineItem(value: string, url?: string, label?: string) {
  const prefix = label
    ? `<b>${escape(label)}</b>&ensp;`
    : ''
  const content = url && /^https?:\/\//i.test(url)
    ? `<a href="${escape(url)}" style="text-decoration:none">${escape(value)}</a>`
    : escape(value)
  return `<span style="display:inline-block;vertical-align:middle;max-width:100%;overflow-wrap:anywhere">${prefix}${content}</span>`
}

/** 构造 App 原生目录小标题。 */
export function chapterTag(input: { wordCount?: number, publishedAt?: string, volume?: string, commentCount?: number }) {
  return formatMeta([
    input.volume,
    formatWordCount(input.wordCount),
    formatDateTime(input.publishedAt),
    isValidCount(input.commentCount)
      ? `${input.commentCount} 条章评`
      : '',
  ])
}

/** 指向 source.actions 的可缓存点击动作。仅传公开标识，参数会存入正文。 */
export function action(name: string, input = '') {
  const encoded = encodeURIComponent(JSON.stringify([name, input])).replace(/'/g, '%27')
  return `qysgAction(\`${encoded}\`)`
}

interface CommentAction {
  count?: number
  /** 使用 action() 生成的书源脚本。 */
  action: string
}

/** 行内原生气泡。未知数量时省略。 */
export function commentBubble(options: CommentAction) {
  return isValidCount(options.count)
    ? contentImage({ url: `dp:${options.count}`, js: options.action })
    : ''
}

/** 独占一行的章末按钮。传入 await ctx.screenWidth() 补偿宽屏等比放大。 */
export function chapterComments(options: CommentAction & { width?: number, showWithoutCount?: boolean }) {
  if (!isValidCount(options.count) && !options.showWithoutCount)
    return ''
  const label = isValidCount(options.count)
    ? ` ${options.count > 9999
      ? '9999+'
      : String(options.count)}`
    : ''
  const width = options.width && Number.isFinite(options.width)
    ? Math.max(320, Math.round(options.width))
    : 360
  // 只扩展透明画布。中文使用字符引用，让 btoa 的输入保持 ASCII。
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="46" viewBox="0 0 ${width} 46">
<g transform="translate(${(width - 136) / 2} 6)">
<rect width="136" height="34" rx="17" fill="#116e60"/>
<path d="M17 10h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6l-5 3v-3a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM20 16h5M116 13l4 4-4 4" stroke="white" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<text x="70" y="22" text-anchor="middle" font-size="14" fill="white">&#31456;&#35780;${label}</text></g></svg>`
  return contentImage({ url: `data:image/svg+xml;base64,${btoa(svg)}`, js: options.action })
}

/** 生成原生简介。自动清理正文、转义文本并略去空区域。 */
export function bookIntro(input: {
  summary?: string
  /** 标签可带 HTTP(S) 链接，按可用宽度自然换行。 */
  tags?: { label: string, url?: string }[]
  /** 作者、分类等具名字段。提供 HTTP(S) 地址时，值可点击。 */
  fields?: { label: string, value: string, url?: string }[]
  /** 评分、阅读量等补充信息。 */
  meta?: (string | number | undefined | null)[]
  updatedAt?: string
  chapterCount?: number
  actions?: (CommentAction & { label: string })[]
}) {
  const date = formatDateTime(input.updatedAt)
  const update = formatMeta([
    date && `<b>更新</b>&ensp;${date}`,
    isValidCount(input.chapterCount)
      ? `共 ${input.chapterCount} 章`
      : '',
  ])
  const metadata = [
    update,
    escape(formatMeta(input.meta ?? [])),
  ].filter(Boolean).join('<br>')
  const summary = escape(cleanText(input.summary)).replace(/\n/g, '<br>')
  const fields = input.fields?.filter(item => item.label.trim() && item.value.trim())
    .map(item => inlineItem(item.value, item.url, item.label))
    .join('　')
  const tags = input.tags?.filter(item => item.label.trim())
    .map((item, index) => inlineItem(item.label, item.url, index === 0
      ? '标签'
      : undefined))
    .join(' ')
  const details = [fields, tags && `<div style="word-spacing:0.25em">${tags}</div>`].join('')
  const buttons = input.actions?.map((item) => {
    const label = formatMeta([
      escape(item.label),
      isValidCount(item.count)
        ? item.count
        : '',
    ])
    return `<button>${label} @onclick:${item.action}</button>`
  }).join(' ')
  const parts: string[] = []
  function group(content: string, color?: string) {
    if (!content)
      return
    const inset = color
      ? `border-left:3px solid ${color};padding-left:10px;line-height:1.6;`
      : 'padding-left:13px;'
    parts.push(`<div style="${inset}${parts.length ? 'margin-top:12px' : ''}">${content}</div>`)
  }
  group(metadata, '#38A3E8')
  group(summary, '#20B89A')
  group(details, '#E9A23B')
  group(buttons ?? '')
  return {
    html: parts.join(''),
  }
}
