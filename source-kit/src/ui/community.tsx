import type { JSX } from 'preact'
import type { RatingValue } from './rating.tsx'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import styles from './community.module.css'
import { createPager, usePager } from './pager.ts'
import { Rating } from './rating.tsx'
import { Select } from './select.tsx'

export interface CommentItem {
  id: string
  author: string
  avatar?: string
  badge?: string
  createdAt?: string
  content: string
  images?: string[]
  likes?: number
  rating?: RatingValue
  /** 动态评论可按总数加载缺少的回复。静态评论只展示 replies 中已有的内容。 */
  replyCount?: number
  /** 仅知道有回复时，按需加载并隐藏未知的条数。 */
  hasReplies?: boolean
  replies?: CommentItem[]
}

export interface CommentQuery {
  page: number
  sort: string
  parent?: string
}
interface Props {
  title?: string
  sorts?: Record<string, string>
  load: (query: CommentQuery) => Promise<{ items: CommentItem[], more: boolean, total?: number, maxPages?: number }>
}

function mergeReplies(initial: CommentItem[] | undefined, items: CommentItem[]) {
  if (!initial?.length)
    return items
  const rows = new Map(initial.map(item => [item.id, item]))
  for (const item of items)
    rows.set(item.id, item)
  return Array.from(rows.values())
}

function Comments({ load, sort, parent, initial, toolbar }: Pick<Props, 'load'> & Omit<CommentQuery, 'page'> & {
  initial?: CommentItem[]
  toolbar?: (total?: number) => JSX.Element
}) {
  const [pager] = useState(() => createPager(async (page) => {
    const result = await load({ page, sort, parent })
    return {
      items: result.items,
      hasMore: result.more,
      total: result.total,
      maxPages: result.maxPages,
    }
  }, item => item.id))
  const next = usePager(() => pager)
  useEffect(() => {
    void next()
  }, [next])
  const rows = mergeReplies(initial, pager.items)
  return (
    <>
      {toolbar?.(pager.total)}
      {rows.map(item => <Comment key={item.id} item={item} load={load} sort={sort} />)}
      {pager.diagnostic && <p class="qysg-status" role="status">{pager.diagnostic.message}</p>}
      {pager.loading || (!pager.page && !pager.failed)
        ? <p class="qysg-status" role="status">加载中…</p>
        : pager.hasMore || pager.failed
          ? (
              <button class="qysg-link qysg-more" onClick={() => next()}>
                {pager.failed
                  ? '重试'
                  : parent ? '查看更多回复' : '加载更多'}
              </button>
            )
          : !rows.length && <p class="qysg-status">暂无评论</p>}
    </>
  )
}

function photoUrl(value?: string) {
  if (!value)
    return
  if (/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(value))
    return value
  try {
    const url = new URL(value, document.baseURI)
    if (url.protocol === 'https:' || url.protocol === 'http:')
      return url.href
  }
  catch {

  }
}

function Photos({ images }: { images: string[] }) {
  const modal = useRef<HTMLDialogElement>(null)
  const [preview, setPreview] = useState('')
  const [failed, setFailed] = useState<string[]>([])
  const photos = images.map(photoUrl).filter((url): url is string => !!url && !failed.includes(url))
  if (!photos.length && failed.length) {
    return (
      <button type="button" class="qysg-link" onClick={() => setFailed([])}>
        图片加载失败，点击重试
      </button>
    )
  }
  if (!photos.length)
    return null
  return (
    <div class={styles.photos}>
      {photos.map(url => (
        <button
          key={url}
          type="button"
          aria-label="放大评论图片"
          onClick={() => {
            setPreview(url)
            modal.current!.showModal()
          }}
        >
          <img src={url} alt="评论图片" loading="lazy" onError={() => setFailed(list => [...list, url])} />
        </button>
      ))}
      <dialog class={styles.preview} ref={modal} aria-label="评论图片" onClick={() => modal.current!.close()}>
        <button type="button" aria-label="关闭大图">
          {preview && <img src={preview} alt="评论图片" />}
        </button>
      </dialog>
    </div>
  )
}

function revealComment(element: HTMLElement) {
  const margin = Number.parseFloat(getComputedStyle(element).scrollMarginTop)
  if (element.getBoundingClientRect().top < margin)
    element.scrollIntoView({ block: 'start' })
}

function Toggle({ expanded, onToggle, label, paired }: {
  expanded?: boolean
  onToggle: (value: boolean) => void
  paired?: boolean
  label: string
}) {
  return (
    <button
      type="button"
      class={`qysg-link ${styles.toggle}`}
      data-paired={paired || undefined}
      aria-expanded={!!expanded}
      onClick={() => onToggle(!expanded)}
    >
      {label}
    </button>
  )
}

function CommentText({ content, images, paired }: Pick<CommentItem, 'content' | 'images'> & { paired: boolean }) {
  const body = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState<boolean>()
  const [overflow, setOverflow] = useState(false)
  useLayoutEffect(() => {
    const element = body.current!
    if (!element || expanded)
      return
    if (expanded === false)
      revealComment(element.closest('article')!)
    function measure() {
      if (element.clientHeight)
        setOverflow(element.scrollHeight > element.clientHeight + 1)
    }
    measure()
    const observer = new window.ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [content, expanded])
  return (
    <>
      {content && <p ref={body} class={expanded ? undefined : styles.clamped}>{content}</p>}
      {!!images?.length && <Photos images={images} />}
      {content && overflow && <Toggle label={expanded ? '收起全文' : '展开全文'} expanded={expanded} onToggle={setExpanded} paired={paired} />}
    </>
  )
}

function Comment({ item, load, sort }: Partial<Pick<Props, 'load'>> & { item: CommentItem, sort: string }) {
  const [showReplies, setShowReplies] = useState<boolean>()
  const card = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (showReplies === false && card.current)
      revealComment(card.current)
  }, [showReplies])
  const [broken, setBroken] = useState('')
  const avatar = photoUrl(item.avatar)
  const tone = Array.from(item.author).reduce((hash, char) => (hash * 31 + char.codePointAt(0)!) % 5, 0)
  const included = item.replies?.length ?? 0
  const count = load
    ? Math.max(item.replyCount ?? 0, included)
    : included
  const unknownCount = !!load && !!item.hasReplies && item.replyCount == null
  const hasReplies = count > 0 || unknownCount
  const expandLabel = unknownCount
    ? '展开回复'
    : `展开 ${count} 条回复`
  return (
    <article ref={card} class={styles.comment}>
      <header>
        <span class={styles.avatar} data-tone={tone} aria-hidden="true">
          {avatar && avatar !== broken
            ? <img alt="" loading="lazy" src={avatar} onError={() => setBroken(avatar)} />
            : Array.from(item.author)[0] || '读'}
        </span>
        <div class={styles.profile}>
          <strong>{item.author}</strong>
          {item.badge && <span class={styles.badge}>{item.badge}</span>}
          {item.createdAt && <small>{item.createdAt}</small>}
        </div>
        {item.likes != null && (
          <small class={styles.likes} aria-label={`${item.likes} 赞`}>
            {`♡ ${item.likes}`}
          </small>
        )}
      </header>
      <div class={styles.body}>
        {item.rating && <Rating {...item.rating} />}
        <CommentText content={item.content} images={item.images} paired={hasReplies && !showReplies} />
        {showReplies !== undefined && (
          <div class={styles.thread} hidden={!showReplies}>
            {load && (unknownCount || count > included)
              ? <Comments sort={sort} load={load} parent={item.id} initial={item.replies} />
              : item.replies?.map(reply => <Comment key={reply.id} item={reply} load={load} sort={sort} />)}
          </div>
        )}
        {hasReplies && <Toggle label={showReplies ? '收起回复' : expandLabel} expanded={showReplies} onToggle={setShowReplies} />}
      </div>
    </article>
  )
}

type CommunityOptions = (Props & { comments?: never }) | { title?: string, comments: CommentItem[], load?: never, sorts?: never }

export function CommunityPage({ title, sorts = {}, load, comments }: CommunityOptions) {
  const [sort, setSort] = useState(Object.keys(sorts)[0] ?? '')
  function toolbar(total?: number) {
    return (
      <div class={styles.heading}>
        <strong>
          {total == null
            ? '全部评论'
            : `全部评论 · ${total}`}
        </strong>
        {Object.keys(sorts).length > 0 && (
          <Select label="排序" options={sorts} value={sort} onChange={setSort} />
        )}
      </div>
    )
  }
  return (
    <>
      {title && <h1 class={styles.title}>{title}</h1>}
      {load
        ? <Comments key={sort} load={load} sort={sort} toolbar={toolbar} />
        : (
            <>
              {toolbar(comments.length)}
              {comments.length
                ? comments.map(item => <Comment key={item.id} item={item} sort={sort} />)
                : <p class="qysg-status">暂无评论</p>}
            </>
          )}
    </>
  )
}
