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
    { label: '找书', name: 'discover', input: 'browse' },
    { label: '作品榜', name: 'discover', input: 'books' },
    { label: '作者榜', name: 'discover', input: 'authors' },
  ]
}
if (window.preview.id === 'po18x') {
  window.preview.actions = [
    { label: '找书', name: 'browse' },
  ]
}

window.offlineFetch = async (request, body) => {
  const url = new URL(request.url ?? request, location.href)
  const page = Number(url.searchParams.get('page') ?? 1)
  const reply = /^\/api\/v1\/comments\/\d+\/replies$/.test(url.pathname)
  const method = typeof body === 'string' && body
    ? 'POST'
    : 'GET'
  window.recordCall(`${method} ${url.pathname}${decodeURI(url.search)}`)
  if (window.preview.id === 'po18x') {
    if (url.pathname.startsWith('/sort/')) {
      return new Response(`<div class="filterbook"><dl>
        <dd class="bookname"><a href="/info/7.html">云海来信</a><span>作者：青山</span></dd>
        <dd class="bookintro">少年在一封来信里读到了未来。</dd>
      </dl></div><div id="pagelink"><strong>1/1</strong></div>`)
    }
    if (url.pathname.endsWith('/search.php')) {
      const params = new URLSearchParams(body || url.search)
      const keyword = params.get('searchkey') ?? ''
      const text = document.createElement('span')
      text.textContent = keyword
      return new Response(`<div class="c_nav"><span class="hot">${text.innerHTML}</span></div>
        <div id="jieqi_page_contents"><div class="c_row"><div class="c_subject">
        <a href="/info/8.html">${params.get('searchtype') === 'author'
          ? '青山作品'
          : '书名匹配'}</a></div></div></div>`)
    }
  }
  if (window.preview.id === 'alicesw' && url.pathname === '/api/v1/tags') {
    return Response.json({
      data: [
        { name: '冒险' },
        { name: '成长' },
        { name: '纯爱' },
        { name: '青梅竹马' },
        { name: '校园生活' },
      ],
    })
  }
  if (window.preview.id === 'alicesw' && url.pathname === '/api/v1/authors/rankings') {
    const items = Array.from({
      length: page === 1
        ? 20
        : 1,
    }, (_, index) => {
      const rank = (page - 1) * 20 + index + 1
      return {
        user_no: rank + 41,
        name: rank === 1
          ? '青山'
          : `作者${rank}`,
        value: url.searchParams.get('board') === 'praise'
          ? 0.25
          : 100 - rank,
        rank,
        works: 2,
        followers: 30,
      }
    })
    return Response.json({
      data: {
        items,
        has_more: page === 1,
      },
    })
  }
  if (window.preview.id === 'alicesw' && url.pathname.endsWith('/books')) {
    const authorId = Number(url.searchParams.get('author_id'))
    const author = authorId > 42
      ? `作者${authorId - 41}`
      : '青山'
    const name = authorId
      ? `${author}作品`
      : '云海来信'
    const id = authorId * 100 + page
    const book = {
      book_no: 700 + id,
      id,
      title: name,
      author_name: author,
      synopsis: '少年在一封来信里读到了未来。',
      category: { name: '科幻' },
      status: url.searchParams.get('status') || 'published',
      word_count: 650000,
    }
    const items = url.pathname.includes('/search/')
      ? 'items'
      : 'books'
    return Response.json({
      data: {
        [items]: [book],
        page,
        total_pages: 2,
        total: 2,
      },
    })
  }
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
