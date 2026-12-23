import type { ComponentChildren } from 'preact'
import type { PageContext } from '../../app/page.ts'
import type { Book } from '../../types/models.ts'
import { useState } from 'preact/hooks'
import { formatMeta, formatWordCount } from '../../presentation/format.ts'
import { useSource } from '../context.tsx'
import styles from './library.module.css'

export type LibraryBook = Book & { status?: string }

export interface BookActions {
  onOpen: (url: string) => Promise<void>
  onAuthor?: (name: string) => void
}

interface CardProps extends Partial<BookActions> {
  book: LibraryBook
  children?: ComponentChildren
}

const opening = new WeakSet<PageContext>()

async function openBook(ctx: PageContext, url: string, open = ctx.app.openBook) {
  if (opening.has(ctx))
    return
  opening.add(ctx)
  let dismiss: (() => void) | undefined
  const timer = setTimeout(() => {
    dismiss = ctx.notify('正在打开书籍…')
  }, 1500)
  try {
    await open(url)
  }
  catch {
    ctx.notify('打开书籍失败，请重试')
  }
  finally {
    clearTimeout(timer)
    dismiss?.()
    opening.delete(ctx)
  }
}

/** 独立传入 onOpen 时由调用方处理互斥及反馈。列表插槽直接透传 actions。 */
export function BookCard({ book, onOpen, onAuthor, children }: CardProps) {
  const ctx = useSource()
  const [brokenCover, setBrokenCover] = useState('')
  const cover = typeof book.coverUrl === 'string'
    ? book.coverUrl
    : book.coverUrl.url
  const initials = Array.from(book.name).slice(0, 4).join('')
  const tone = book.bookUrl.split('').reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % 3, 0)
  const description = formatMeta([book.kind, book.status])
  const words = /^\d+$/.test(book.wordCount)
    ? formatWordCount(Number(book.wordCount), true)
    : book.wordCount
  const meta = description || words
  return (
    <article class={styles.book}>
      <div class={styles.cover} data-tone={tone} aria-hidden="true">
        {/^https?:\/\//i.test(cover) && brokenCover !== cover
          ? <img loading="lazy" src={cover} alt="" onError={() => setBrokenCover(cover)} />
          : <span>{initials}</span>}
      </div>
      <div class={styles.details}>
        <button
          type="button"
          class={styles.title}
          data-book={book.bookUrl}
          onClick={() => onOpen
            ? onOpen(book.bookUrl)
            : openBook(ctx, book.bookUrl)}
        >
          {book.name}
        </button>
        {(book.author || meta) && (
          <div class={styles.meta}>
            {book.author && (onAuthor
              ? (
                  <button type="button" class={styles.author} aria-label={`搜索作者${book.author}`} onClick={() => onAuthor(book.author)}>
                    {book.author}
                    {' '}
                    ›
                  </button>
                )
              : <span>{book.author}</span>)}
            {meta && (
              <span class={styles.facts}>
                {meta}
                {description && words && <span class={styles.words}>{` · ${words}`}</span>}
              </span>
            )}
          </div>
        )}
        {typeof book.intro === 'string' && book.intro && <p>{book.intro}</p>}
        {book.latestChapterTitle && (
          <small>
            最新：
            {book.latestChapterTitle}
          </small>
        )}
        {children && <div class={styles.extra}>{children}</div>}
      </div>
    </article>
  )
}

interface BooksProps extends Partial<BookActions> {
  books: readonly LibraryBook[]
  grid?: boolean
  card?: (book: LibraryBook, actions: BookActions) => ComponentChildren
}

export function BookList({ books, grid, card, ...props }: BooksProps) {
  const ctx = useSource()
  const actions: BookActions = {
    ...props,
    onOpen: url => openBook(ctx, url, props.onOpen),
  }
  return (
    <div class={[styles.books, grid && styles.grid].filter(Boolean).join(' ')}>
      {books.map(book => card
        ? <div key={book.bookUrl}>{card(book, actions)}</div>
        : <BookCard key={book.bookUrl} book={book} {...actions} />)}
    </div>
  )
}

export function BookGrid(props: BooksProps) {
  return <BookList {...props} grid />
}
