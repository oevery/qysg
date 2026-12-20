import type { SourceContext } from '@oevery/qysg-source-kit'
import { communityPage, title } from '@oevery/qysg-source-kit/ui'

// 公开评论由半屏同源读取。站点响应只作为数据，登录凭据不进入 HTML。
const loader = `
window.loadComments = async ({ id, sort, page, parent }) => {
  const url = new URL('/api/v1/comments', location.origin)
  if (parent) {
    url.pathname += \`/\${encodeURIComponent(parent)}/replies\`
  }
  else {
    url.searchParams.set('target_type', id)
    url.searchParams.set('target_id', targetId)
    if (sort && sort !== 'latest')
      url.searchParams.set('sort', sort)
  }
  url.searchParams.set('page', page)
  url.searchParams.set('page_size', '20')
  const response = await fetch(url, { credentials: 'same-origin' })
  if (!response.ok)
    throw new Error('http')
  const { data } = await response.json()
  function map(row) {
    const author = row.is_anonymous ? '匿名读者' : row.user?.nickname || '读者'
    return {
      id: String(row.comment_no),
      author,
      avatar: row.is_anonymous ? undefined : row.user?.avatar_url,
      badge: !row.is_anonymous && row.user?.is_author ? '作者' : '',
      content: row.content ?? '',
      likes: row.like_count,
      createdAt: row.created_at?.replace('T', ' ').slice(0, 16),
      images: row.images?.map(image => typeof image === 'string' ? image : image.url),
      replyCount: row.reply_count,
      replies: row.replies?.map(map),
    }
  }
  return { items: data.comments.map(map), total: data.total, more: data.has_more ?? page < data.total_pages }
}
`

export function openComments(ctx: SourceContext, site: string, kind: 'chapter' | 'book', id: string, name?: string) {
  const label = kind === 'chapter'
    ? '章评'
    : '书评'
  const sorts = {
    latest: '最新',
    hot: '最热',
    likes: '点赞最多',
    replies: '回复最多',
  }
  const tabs = [
    {
      id: kind,
      sorts,
      header: name
        ? title(name)
        : undefined,
    },
  ]
  const script = `const targetId = ${JSON.stringify(id)}\n${loader}`
  return ctx.browser.sheet({
    url: site,
    title: label,
    html: communityPage({ title: label, tabs, script }),
  })
}
