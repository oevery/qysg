// 离线样本只替换站点响应。入口仍走真实主源的 qysgAction 和页面参数校验。
if (window.preview.id === 'alicesw') {
  window.preview.actions = [
    { label: '书源设置', name: 'editRoute' },
    {
      label: '书评',
      name: 'book',
      input: { id: 101, title: '云海来信 · 书评' },
    },
    {
      label: '章评',
      name: 'chapter',
      input: { number: '202', title: '第二章 · 章评' },
    },
  ]
}

window.offlineFetch = async (request) => {
  const url = new URL(request.url ?? request, location.href)
  const page = Number(url.searchParams.get('page') ?? 1)
  const reply = /^\/api\/v1\/comments\/\d+\/replies$/.test(url.pathname)
  window.recordCall(`GET ${url.pathname} · 第 ${page} 页`)
  if (window.preview.id !== 'alicesw' || (!reply && url.pathname !== '/api/v1/comments'))
    return new Response('未匹配离线请求', { status: 404 })
  const response = document.querySelector('#response').value
  if (response === 'failed')
    return new Response(null, { status: 503 })
  if (response === 'empty') {
    return Response.json({
      data: { comments: [], total_pages: 0 },
    })
  }
  const kind = url.searchParams.get('target_type') === 'chapter'
    ? '章评'
    : '书评'
  const target = url.searchParams.get('target_id')
  const sort = url.searchParams.get('sort') ?? 'latest'
  const comments = reply
    ? [
        {
          comment_no: 300 + page,
          user: { nickname: '白露' },
          content: page === 1
            ? '重读才发现第一章已经写了地址。'
            : '邮戳的日期也对上了。',
        },
      ]
    : [
        {
          comment_no: page,
          user: { nickname: '江远' },
          content: `${kind} #${target} · ${sort} · 第 ${page} 页`,
          reply_count: 2,
          like_count: 3,
        },
      ]
  return Response.json({
    data: {
      comments,
      total: 2,
      total_pages: 2,
    },
  })
}
