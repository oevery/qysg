import type { CommentItem, CommentQuery } from '@oevery/qysg-source-kit/ui'
import { CommunityPage, useSource } from '@oevery/qysg-source-kit/ui'

interface Row {
  comment_no: number
  is_anonymous?: boolean
  user?: { nickname: string, avatar_url?: string, is_author?: boolean }
  content?: string
  like_count?: number
  created_at?: string
  images?: (string | { url: string })[]
  reply_count?: number
  replies?: Row[]
}

export default function Comments() {
  const { input } = useSource()
  if (!input || typeof input !== 'object' || !('kind' in input) || !('id' in input)
    || (input.kind !== 'book' && input.kind !== 'chapter') || typeof input.id !== 'string' || !/^\d+$/.test(input.id)) {
    return <p>评论参数无效</p>
  }
  const { kind: id, id: targetId } = input
  const name = 'name' in input && typeof input.name === 'string'
    ? input.name
    : undefined
  async function load({ sort, page, parent }: CommentQuery) {
    const url = new URL('/api/v1/comments', document.baseURI)
    if (parent) {
      url.pathname += `/${encodeURIComponent(parent)}/replies`
    }
    else {
      url.searchParams.set('target_type', id)
      url.searchParams.set('target_id', targetId)
      if (sort && sort !== 'latest')
        url.searchParams.set('sort', sort)
    }
    url.searchParams.set('page', String(page))
    url.searchParams.set('page_size', '20')
    // eslint-disable-next-line no-restricted-globals -- 评论接口使用当前 WebView 同源会话，不能改用 App CookieJar。
    const response = await fetch(url, { credentials: 'same-origin' })
    if (!response.ok)
      throw new Error('http')
    const { data } = await response.json()
    function map(row: Row): CommentItem {
      const author = row.is_anonymous
        ? '匿名读者'
        : row.user?.nickname || '读者'
      return {
        id: String(row.comment_no),
        author,
        avatar: row.is_anonymous ? undefined : row.user?.avatar_url,
        badge: !row.is_anonymous && row.user?.is_author
          ? '作者'
          : '',
        content: row.content ?? '',
        likes: row.like_count,
        createdAt: row.created_at?.replace('T', ' ').slice(0, 16),
        images: row.images?.map(image => typeof image === 'string'
          ? image
          : image.url),
        replyCount: row.reply_count,
        replies: row.replies?.map(map),
      }
    }
    return {
      items: data.comments.map(map),
      total: data.total,
      more: data.has_more ?? page < data.total_pages,
    }
  }
  return (
    <CommunityPage
      title={name}
      load={load}
      sorts={{
        latest: '最新',
        hot: '最热',
        likes: '点赞最多',
        replies: '回复最多',
      }}
    />
  )
}
