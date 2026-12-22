import type { Book } from '../types/models.ts'
import type { Slot } from './fragment.ts'
import { empty, meta } from './components.ts'
import { errorState, skeleton } from './controls.ts'
import { formatMeta, formatWordCount } from './format.ts'
import { escape, html, render } from './fragment.ts'

export interface ResultPage<T> {
  items: readonly T[]
  hasMore: boolean
}

/** 实例对应一次查询。刷新期间保留原列表，失败时重试同一页。 */
export function createPager<T>(load: (page: number) => Promise<ResultPage<T>>, key: (item: T) => string) {
  let items = new Map<string, T>()
  let page = 0
  let hasMore = true
  let pending: Promise<void> | undefined
  let failed = 0
  function request(next: number) {
    if (pending)
      return pending
    failed = 0
    pending = Promise.resolve().then(() => load(next)).then((result) => {
      const updated = next === 1
        ? new Map<string, T>()
        : new Map(items)
      for (const item of result.items) {
        const id = key(item)
        if (!updated.has(id))
          updated.set(id, item)
      }
      items = updated
      page = next
      hasMore = result.hasMore && result.items.length > 0
    }).catch(() => {
      failed = next
    }).finally(() => {
      pending = undefined
    })
    return pending
  }
  return {
    get items() { return Array.from(items.values()) },
    get page() { return page },
    get loading() { return !!pending },
    get failed() { return !!failed },
    get hasMore() { return hasMore },
    refresh: () => request(1),
    next: () => hasMore || failed
      ? request(failed || page + 1)
      : Promise.resolve(),
  }
}

export type LibraryBook = Book & { status?: string }

export function bookCard(book: LibraryBook, options: { extra?: Slot, authorSearch?: boolean, introLines?: number } = {}) {
  const { name, author, kind, wordCount, latestChapterTitle, status } = book
  const cover = typeof book.coverUrl === 'string'
    ? book.coverUrl
    : book.coverUrl.url
  const words = /^\d+$/.test(wordCount)
    ? formatWordCount(Number(wordCount), true)
    : wordCount
  const intro = typeof book.intro === 'string'
    ? book.intro
    : ''
  const lines = Math.max(0, Math.floor(options.introLines ?? 2))
  const byline = options.authorSearch && author
    ? `<button type="button" data-author="${escape(author)}">${escape(author)} ›</button>`
    : escape(author)
  return html(`<article class="book">
    <div class="cover" aria-hidden="true"><span>${escape(name.slice(0, 20))}</span>${/^https?:\/\//i.test(cover)
      ? `<img alt="" loading="lazy" src="${escape(cover)}">`
      : ''}</div>
    <div class="book-info">
      <button type="button" data-book="${escape(book.bookUrl)}">${escape(name)}</button>
      <div class="byline">${byline}${author && kind
        ? ' · '
        : ''}${escape(kind)}</div>
      ${intro && lines
        ? `<p style="-webkit-line-clamp:${lines}">${escape(intro)}</p>`
        : ''}
      ${meta(formatMeta([status, words, latestChapterTitle]))}
      ${options.extra
        ? `<div class="book-extra">${render(options.extra)}</div>`
        : ''}
    </div>
  </article>`)
}

type Results = Pick<ReturnType<typeof createPager<LibraryBook>>, 'loading' | 'failed' | 'hasMore'> & { items: readonly LibraryBook[] }

export function resultFooter(state: Results, emptyMessage = '没有找到书籍，试试其他条件') {
  let footer: Slot
  if (state.loading) {
    footer = state.items.length
      ? meta('加载中…')
      : [
          skeleton(),
          skeleton(),
        ]
  }
  else if (state.failed) {
    footer = errorState('加载失败，请稍后再试', 'more')
  }
  else if (!state.items.length) {
    footer = empty(emptyMessage)
  }
  else {
    footer = state.hasMore
      ? html('<button type="button" data-action="more">加载更多</button>')
      : meta('已全部加载')
  }
  return render(footer)
}

export function bookResults(state: Results, options: {
  card?: (book: LibraryBook) => Slot
  grid?: boolean
  emptyMessage?: string
} = {}) {
  const card = options.card ?? bookCard
  const cards = state.items.map(book => card(book))
  return html(`<div class="books${options.grid ? ' tiles' : ''}">${render(cards)}</div><div class="results-end" role="status">${resultFooter(state, options.emptyMessage)}</div>`)
}

export const resultStyles = `
.books,.results-end{display:grid;gap:var(--gap);margin:var(--gap) 0}
.results-end{text-align:center}
.book{position:relative;display:flex;align-items:flex-start;gap:var(--gap);padding:var(--gap);border:1px solid var(--line);border-radius:var(--radius);background:var(--surface)}
.book:active{border-color:var(--accent)}
.cover{position:relative;display:grid;place-items:center;text-align:center;flex:none;width:26%;max-width:104px;aspect-ratio:3/4;overflow:hidden;border-radius:9px;background:linear-gradient(145deg,var(--soft),var(--line));color:var(--accent);font:600 15px/1.45 serif}
.cover span{padding:10%;border-block:1px solid var(--surface);max-height:5.8em;overflow:hidden}
.book:nth-child(3n+2) .cover{background:linear-gradient(135deg,#645046,#352e2b);color:#ffe9c8}
.book:nth-child(3n) .cover{background:linear-gradient(135deg,#34615c,#153533);color:#fff4cf}
.cover img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.book-info{min-width:0;flex:1}
.book-info button{background:none;padding:0;text-align:left}
.book-info [data-book]{color:inherit;font-size:17px;font-weight:650;line-height:1.45;display:block}
[data-book]:after{content:"";position:absolute;inset:0}
.byline{color:var(--accent);font-size:14px;margin-block:3px}
[data-author],.book-extra{position:relative;z-index:1}
.book-info p,.book-info small,.book-info [data-book]{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.book-info p{font-size:14px;line-height:1.55;color:var(--muted)}
.book-info small{-webkit-line-clamp:1;margin-top:6px;font-size:12px}
.tiles{grid-template-columns:repeat(auto-fill,minmax(min(128px,45%),1fr))}
.tiles .book{display:block}
.tiles .cover{width:100%;max-width:none;margin-bottom:10px}
.books.tiles p,.books.tiles small{display:none}
`
