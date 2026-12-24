import type { ExtractContentOptions } from '../core/parsing/content.ts'
import { Window } from 'happy-dom'
import { parseHtml } from '../core/html.ts'
import { contentStats, inspectContent } from '../core/parsing/content.ts'
import { OperationInputError } from './operation-input.ts'

interface HtmlOptions {
  selector: string
  attr?: string
  details?: boolean
  explain?: boolean
  content?: ExtractContentOptions
}

/** 只访问传入的本地 HTML。默认摘要从不回显 HTML、选择器、属性或正文。 */
export async function inspectHtml(mode: 'query' | 'content', html: string, options: HtmlOptions) {
  const dom = new Window({
    settings: { enableJavaScriptEvaluation: false },
  })
  try {
    const page = parseHtml(html, dom.document as unknown as Document)
    if (mode === 'query') {
      const items = page.findAll(options.selector)
      const data: string[] | undefined = options.details
        ? []
        : undefined
      let nonEmpty = 0
      for (const item of items) {
        const value = options.attr
          ? item.attr(options.attr)
          : item.text()
        if (value)
          nonEmpty++
        data?.push(value)
      }
      return {
        version: 1,
        status: items.length ? 'success' : 'empty',
        count: items.length,
        nonEmpty,
        data,
      }
    }

    const container = page.find(options.selector)
    if (options.content?.exclude !== undefined) {
      // 用空文档检查语法，容器缺失时也能定位错误参数。
      try {
        dom.document.querySelector(options.content.exclude)
      }
      catch {
        throw new OperationInputError('html.exclude')
      }
    }
    const stats = options.explain
      ? contentStats()
      : undefined
    const { text, reason } = inspectContent(page, container, options.content ?? {}, stats)
    return {
      version: 1,
      status: reason ? 'failed' : 'success',
      length: text.length,
      ...(reason && {
        diagnostic: { code: 'parse', field: 'content.text', reason },
      }),
      ...(stats && { explain: stats }),
      ...(options.details && { data: text }),
    }
  }
  finally {
    await dom.happyDOM.close()
  }
}
