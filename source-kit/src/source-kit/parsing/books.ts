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

type BookListOptions = {
  container: string
  items: string
  containerField: string
} & ({ invalid: 'skip' } | { invalid: 'error', itemField: string })

export function bookList(
  ctx: SourceContext,
  document: Q,
  fields: (item: Q) => Pick<Book, 'name' | 'bookUrl'> & Partial<Book>,
  options: BookListOptions,
): Book[] {
  ctx.require(document.find(options.container).exists(), options.containerField)
  const result: Book[] = []
  for (const item of document.findAll(options.items)) {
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
  return [{ title, url: '' }, ...entries.map(([title, url]) => ({ title, url, type: 0 as const }))]
}
