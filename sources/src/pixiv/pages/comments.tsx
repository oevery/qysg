import type { CommentItem, CommentQuery } from '@oevery/qysg-source-kit/ui'
import { CommunityPage, useSource } from '@oevery/qysg-source-kit/ui'
import { api } from '../api.ts'
import { isCommentTarget } from '../comments.ts'

interface Row {
  id: string
  userId: string
  userName: string
  img?: string
  comment: string
  commentDate: string
  stampId?: string | null
  hasReplies?: boolean
  replyToUserName?: string
}

const limit = 20

export default function Comments() {
  const ctx = useSource()
  if (!isCommentTarget(ctx.input))
    return <p>评论参数无效</p>
  const { kind, id, author } = ctx.input
  async function load({ page, parent }: CommentQuery) {
    const path = `${kind}s/comments/${parent ? 'replies' : 'roots'}`
    const query = parent
      ? { comment_id: parent, page }
      : { [`${kind}_id`]: id, offset: (page - 1) * limit, limit }
    const result = await api<{ comments: Row[], hasNext: boolean }>(ctx, path, query)
    ctx.require(Array.isArray(result.comments), 'comments.list')
    const items = result.comments.map((row): CommentItem => {
      const stamp = row.stampId && /^\d+$/.test(row.stampId)
        ? `https://s.pximg.net/common/images/stamp/generated-stamps/${row.stampId}_s.jpg?20180605`
        : undefined
      const reply = parent && row.replyToUserName
        ? `回复 @${row.replyToUserName}：`
        : ''
      return {
        id: row.id,
        author: row.userName || '读者',
        badge: author && row.userId === author
          ? '作者'
          : undefined,
        avatar: row.img,
        createdAt: row.commentDate,
        content: reply + (row.comment || ''),
        images: stamp
          ? [stamp]
          : undefined,
        hasReplies: !parent && row.hasReplies,
      }
    })
    return { items, more: result.hasNext }
  }
  return <CommunityPage load={load} />
}
