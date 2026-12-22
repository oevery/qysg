import type { SourceContext } from '../types/index.ts'
import type { UiPageOptions } from './page.ts'
import { escape, html } from './fragment.ts'
import { page } from './page.ts'

export type PageContext = Pick<SourceContext, 'http' | 'cache' | 'parsePage' | 'requestPage' | 'fetchPage' | 'parseJson' | 'require'> & {
  root: HTMLElement
  input: string
  /** 请求原生打开详情。返回值不代表入架状态。 */
  openBook: (bookUrl: string) => Promise<void>
  searchBooks: (keyword: string) => Promise<void>
}

export type PageEntry = (ctx: PageContext) => void | Promise<void>

// 构建时注入独立模块，前台和主源各自拥有运行时与闭包。
declare const __QYSG_PAGE__: string

const client = typeof __QYSG_PAGE__ === 'undefined'
  ? undefined
  : __QYSG_PAGE__

export function openPage(ctx: SourceContext, options: Omit<UiPageOptions, 'script'> & { input?: string }) {
  if (!client)
    throw new Error('缺少 pages/<id>.ts 前台入口')
  return ctx.browser.startHtml({
    title: options.title,
    html: page({
      ...options,
      body: html(`<main id="qysg-page" data-input="${escape(options.input ?? '')}"></main>`),
      script: client,
    }),
  })
}
