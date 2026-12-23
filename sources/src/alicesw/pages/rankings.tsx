import { BookCard, BrowsePage, PagedList, Segmented, useSource } from '@oevery/qysg-source-kit/ui'
import { useState } from 'preact/hooks'
import { apiDefaults, data, validId } from '../books.ts'
import { category, loadBooks } from './browse.tsx'
import styles from './rankings.module.css'

const periods = { day: '日榜', week: '周榜', month: '月榜' }
const boards = {
  rising: {
    label: '飙升榜',
    id: 20,
    description: '按收藏净增相对原有收藏的增幅排名',
    periods,
  },
  hot: {
    label: '热度榜',
    id: 18,
    description: '综合有效阅读人数、收藏净增和评论人数',
    periods,
  },
  serial: {
    label: '连载榜',
    id: 25,
    description: '按热度统计连载中的作品',
    periods,
  },
  new: {
    label: '新书榜',
    id: 19,
    description: '首次上架 30 天内的新书，按热度排名',
    periods,
  },
  favorites: {
    label: '收藏榜',
    id: 21,
    description: '统计所选周期的净增收藏，总榜按累计收藏排名',
    periods: { ...periods, total: '总榜' },
  },
  words: {
    label: '字数榜',
    id: 22,
    description: '按已发布章节的总字数排名',
    periods: {},
  },
}

const recent = { '7d': '近 7 天', '30d': '近 30 天', 'all': '全部' }
const authors = {
  praise: { label: '最受好评', description: '近 30 天新读者加入书架的比例', periods: {} },
  favorites: { label: '收藏最多', description: '原创作品的收藏人数', periods: recent },
  new: {
    label: '新作者',
    description: '按首部作品上架时间筛选，按收藏与粉丝合计排名',
    periods: { '30d': '近 30 天', '90d': '近 90 天', '180d': '近 180 天' },
  },
  followers: { label: '粉丝最多', description: '仍在关注作者的读者人数', periods: recent },
  diligent: {
    label: '勤奋更新',
    description: '新发布章节的总字数',
    periods: {
      '7d': '近 7 天',
      '30d': '近 30 天',
      '90d': '近 90 天',
      'all': '全部',
    },
  },
}

function useBoard<K extends string>(options: Record<K, { label: string, periods: Record<string, string> }>, initial: NoInfer<K>, fallback: string) {
  const [key, setKey] = useState<K>(initial)
  const [period, setPeriod] = useState(fallback)
  const choices = options[key].periods
  function changeBoard(id: string) {
    const next = id as K
    setKey(next)
    if (!Object.hasOwn(options[next].periods, period))
      setPeriod(fallback)
  }
  const labels = Object.fromEntries(Object.keys(options).map(id => [id, options[id as K].label]))
  const controls = (
    <div class={styles.controls}>
      <Segmented label="榜单" options={labels} value={key} onChange={changeBoard} />
      {Object.keys(choices).length > 0 && <Segmented label="周期" options={choices} value={period} onChange={setPeriod} />}
    </div>
  )
  return { controls, key, period }
}

export function BookRankings({ origin }: { origin: string }) {
  const { key, controls, period } = useBoard(boards, 'rising', 'week')
  const board = boards[key]
  return (
    <>
      {controls}
      <BrowsePage
        fixedLayout
        subtitle={board.description}
        queryKey={[key, period]}
        filters={[category]}
        load={(ctx, query) => loadBooks(ctx, origin, query, {
          board: board.id,
          period: key === 'words'
            ? undefined
            : period,
        })}
        card={(book, actions) => <BookCard book={book} {...actions} leading={<strong class={styles.rank}>{book.rank}</strong>} />}
      />
    </>
  )
}

interface Author {
  user_no: number
  rank: number
  name: string
  followers: number
  works: number
  value: number
}

export function AuthorRankings({ origin }: { origin: string }) {
  const ctx = useSource()
  const { key, controls, period } = useBoard(authors, 'praise', '30d')
  const [selected, select] = useState<{ author: Author, scroll: number }>()
  async function load(page: number) {
    const api = ctx.http.create(apiDefaults(origin))
    const response = await api('/authors/rankings', {
      query: {
        board: key,
        period,
        page,
        page_size: 20,
      },
    })
    const result = data<{ items: Author[], has_more: boolean }>(ctx, response)
    ctx.require(Array.isArray(result.items) && result.items.every(item => validId(item.user_no) && item.name), 'authors.list')
    return { items: result.items, hasMore: result.has_more }
  }
  return (
    <>
      <div hidden={!!selected}>
        {controls}
        <p class={styles.description}>{authors[key].description}</p>
        <PagedList
          queryKey={[key, period]}
          load={load}
          itemKey={author => String(author.user_no)}
          empty="暂无作者"
          renderItem={author => (
            <button
              class={styles.author}
              type="button"
              onClick={() => {
                select({ author, scroll: window.scrollY })
                window.scrollTo(0, 0)
              }}
            >
              <strong class={styles.rank}>{author.rank}</strong>
              <span>
                {author.name}
                <small>
                  作品
                  {author.works}
                  {' '}
                  · 粉丝
                  {author.followers}
                </small>
              </span>
              <strong>
                {key === 'praise'
                  ? `${(author.value * 100).toFixed(1)}%`
                  : author.value}
              </strong>
            </button>
          )}
        />
      </div>
      {selected && (
        <>
          <button
            type="button"
            class="qysg-link"
            onClick={() => {
              select(undefined)
              requestAnimationFrame(() => window.scrollTo(0, selected.scroll))
            }}
          >
            ‹ 返回作者榜
          </button>
          <BrowsePage
            title={selected.author.name}
            load={(ctx, query) => loadBooks(ctx, origin, query, { author: selected.author.user_no })}
          />
        </>
      )}
    </>
  )
}
