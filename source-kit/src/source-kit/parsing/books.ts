import type { Book, Find, Q, SourceContext } from '../../types/index.ts'

/** 必需身份字段由源显式提供，仅统一可选展示字段的默认值。 */
export function createBook(fields: Pick<Book, 'name' | 'bookUrl'> & Partial<Book>): Book {
  return {
    author: '',
    kind: '',
    coverUrl: '',
    intro: '',
    tocUrl: '',
    wordCount: '',
    type: '0',
    latestChapterTitle: '',
    ...fields,
  }
}

/** 详情必填字段各自报告失败。目录地址的回退由调用者在传入前选择。 */
export function createBookDetail(ctx: SourceContext, fields: Pick<Book, 'name' | 'bookUrl' | 'tocUrl'> & Partial<Book>): Book {
  ctx.require(typeof fields.name === 'string' && fields.name.trim(), 'book.name')
  ctx.require(typeof fields.bookUrl === 'string' && fields.bookUrl.trim(), 'book.bookUrl')
  ctx.require(typeof fields.tocUrl === 'string' && fields.tocUrl.trim(), 'book.tocUrl')
  return createBook(fields)
}

type BookListOptions = {
  items: string
  containerField: string
} & (
  /** `container` 检查页面标记，`within` 限制条目选择范围。 */
  { container: string, within?: string } | { container?: never, within: string }
) & ({ invalid: 'skip' } | { invalid: 'error', itemField: string })

/**
 * 用 container 检查页面标记，within 限制查找范围。合法空列表返回空数组。
 * 缺少书名或地址时，invalid 决定跳过条目或按 itemField 报错。
 */
export function bookList(
  ctx: SourceContext,
  document: Q,
  fields: (item: Q) => Pick<Book, 'name' | 'bookUrl'> & Partial<Book>,
  options: BookListOptions,
): Book[] {
  const scope = options.within === undefined
    ? document
    : document.find(options.within)
  ctx.require(scope.exists() && (options.container === undefined || document.find(options.container).exists()), options.containerField)
  const result: Book[] = []
  for (const item of scope.findAll(options.items)) {
    const value = fields(item)
    if (!value.name || !value.bookUrl) {
      if (options.invalid === 'error')
        ctx.require(false, options.itemField)
      continue
    }
    result.push(createBook(value))
  }
  return result
}

export function findGroup(title: string, entries: readonly (readonly [string, string])[]): Find[] {
  return [
    { kind: 'group', title },
    ...entries.map(([title, url]) => ({ kind: 'list' as const, title, url })),
  ]
}
