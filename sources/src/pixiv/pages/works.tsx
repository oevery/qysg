import type { BookActions } from '@oevery/qysg-source-kit/ui'
import type { AuthorRef, Channel } from '../books.ts'
import type { Card } from '../discovery.ts'
import { BookCard, BookList, SourceImage } from '@oevery/qysg-source-kit/ui'
import { isAuthor } from '../books.ts'
import styles from './discover.module.css'

function Tile({ item, onOpen, onAuthor }: { item: Card, onOpen: BookActions['onOpen'], onAuthor?: () => void }) {
  return (
    <>
      <button type="button" class={styles.tile} data-book={item.bookUrl} onClick={() => onOpen(item.bookUrl)}>
        <span class={styles.picture}>
          <SourceImage image={item.coverUrl} fallback={item.name.slice(0, 4)} />
          {item.rank && <span class={styles.rank}>{item.rank}</span>}
          {item.pages > 1 && <span class={styles.count}>{item.badge}</span>}
        </span>
        <strong>{item.name}</strong>
      </button>
      {item.author && (onAuthor
        ? (
            <button type="button" class={styles.artist} aria-label={`搜索作者${item.author}`} onClick={onAuthor}>
              {item.author}
              {' '}
              ›
            </button>
          )
        : <small>{item.author}</small>)}
    </>
  )
}

export function Works({ channel, items, grid, openAuthor, searchTag }: {
  channel: Channel
  items: Card[]
  grid: boolean
  openAuthor?: (author: AuthorRef) => void
  searchTag?: (tag: string) => void
}) {
  const art = channel === 'illust'
  return (
    <div class={art ? styles.gallery : styles.books} data-grid={grid}>
      <BookList
        books={items}
        grid={grid}
        card={(item, actions) => {
          const author = { id: item.userId, channel }
          const onAuthor = openAuthor && isAuthor(author)
            ? () => openAuthor(author)
            : undefined
          if (art)
            return <Tile item={item} onOpen={actions.onOpen} onAuthor={onAuthor} />
          return (
            <BookCard
              {...actions}
              onAuthor={onAuthor}
              book={!grid && channel === 'manga'
                ? { ...item, kind: item.badge }
                : item}
              badge={grid && channel === 'manga'
                ? item.badge
                : undefined}
              leading={item.rank && <span class={styles.rank}>{item.rank}</span>}
            >
              {!grid && searchTag && item.tags.length > 0 && (
                <div class={styles.tags}>
                  {item.tags.map(tag => (
                    <button key={tag} type="button" onClick={() => searchTag(tag)}>{`#${tag}`}</button>
                  ))}
                </div>
              )}
            </BookCard>
          )
        }}
      />
    </div>
  )
}
