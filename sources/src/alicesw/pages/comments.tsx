import type { CommentItem, CommentQuery } from '@oevery/qysg-source-kit/ui'
import { CommunityPage, useSource } from '@oevery/qysg-source-kit/ui'
import { data } from '../books.ts'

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
  const ctx = useSource()
  const { input } = ctx
  if (!input || typeof input !== 'object' || !('kind' in input) || !('id' in input)
    || (input.kind !== 'book' && input.kind !== 'chapter') || typeof input.id !== 'string' || !/^\d+$/.test(input.id)) {
    return <p>评论参数无效</p>
  }
  const { kind: id, id: targetId } = input
  const name = 'name' in input && typeof input.name === 'string'
    ? input.name
    : undefined
  const api = ctx.http.create({ baseUrl: new URL('/api/v1/', document.baseURI).href })
  async function load({ sort, page, parent }: CommentQuery) {
    const path = parent
      ? `/comments/${encodeURIComponent(parent)}/replies`
      : '/comments'
    const query = {
      target_type: parent ? undefined : id,
      target_id: parent ? undefined : targetId,
      sort: parent || sort === 'latest'
        ? undefined
        : sort,
      page,
      page_size: 20,
    }
    const result = data<{ comments: Row[], total: number, has_more?: boolean, total_pages: number }>(
      ctx,
      await api(path, { query }),
      'comments',
    )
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
      items: result.comments.map(map),
      total: result.total,
      more: result.has_more ?? page < result.total_pages,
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
