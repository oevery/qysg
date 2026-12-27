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
if (window.preview.id === 'fqsk') {
  window.preview.actions = [
    { label: '找书', name: 'discover', input: 'browse' },
    { label: '作品榜', name: 'discover', input: 'books' },
    { label: '书源设置', name: 'editRoute' },
    { label: '仙侠分类', name: 'category', input: 'xianxia' },
    { label: '作者作品', name: 'author', input: '7' },
    { label: '相关推荐', name: 'recommendations', input: '7' },
  ]
}
if (window.preview.id === 'yaoluku') {
  window.preview.actions = [
    { label: '精选', name: 'discover', input: 'featured' },
    { label: '找书', name: 'discover', input: 'browse' },
    { label: '穿越历史', name: 'category', input: '5' },
    { label: '作者作品', name: 'author', input: '青山' },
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
  if (window.preview.id === 'yaoluku') {
    const list = (id, name) => `<div class="side_commend"><ul class="flex"><li>
      <div class="img_span"><span>穿越 / 全本</span></div>
      <a href="/book/${id}/"><h2>${name}</h2></a>
      <a href="/author/青山/">青山</a><em class="orange">32万字</em>
    </li></ul></div>`
    const row = (id, name) => `<li><a href="/book/${id}/">${name}</a><a href="/author/青山/">青山</a></li>`
    if (url.pathname === '/') {
      return new Response(`${list(7, '云海来信')}
        <aside><ul class="popular">${row(8, '山中来信')}</ul></aside>
        <div class="sortvisit"><a href="/sort/5/1/">穿越历史</a><ul>${row(9, '江上月')}</ul></div>
        <div class="lastupdate"><ul>${row(10, '明月照远山')}</ul></div>
        <aside><ul class="popular">${row(11, '新雨')}</ul></aside>`)
    }
    if (url.pathname.startsWith('/author/') || url.pathname === '/search/') {
      return new Response(`<div class="side_commend"><ul class="flex"><li class="searchresult">
        <a href="/book/8/"><h3>山中来信</h3></a>
        <p><i class="fa-user-circle-o"></i>青山<span class="s_gray">32 万字</span></p>
      </li></ul></div>`)
    }
    if (url.pathname.includes('/sort/')) {
      const second = url.pathname.endsWith('/2/')
      return new Response(second
        ? `${list(9, '江上月')}<div id="pagelink"><strong>2</strong></div>`
        : `${list(7, '云海来信')}<div id="pagelink"><strong>1</strong><a href="/sort/2/">2</a></div>`)
    }
  }
  if (window.preview.id === 'fqsk') {
    if (url.pathname === '/book-7.html') {
      return new Response(`<h1 class="book_name">云海来信</h1><div class="book_title"><p class="author">作者：青山</p></div>
        <ul class="zztj_list"><li><a href="book-7.html">云海来信</a></li><li><a href="book-8.html">云海续篇</a></li></ul>
        <ul class="tlzp_list"><li><div class="tlzp_r"><h3><a href="book-11.html">远山</a></h3><p>作者：星河</p></div></li></ul>`)
    }
    if (url.pathname === '/search.html') {
      if (page === 2) {
        return new Response(`<div class="sousuojieguo"><ul><li><a class="biaoti" href="book-12.html">山中来信</a></li></ul></div>
          <a class="pageBtn">2</a>`)
      }
      return new Response(`<div class="sousuojieguo"><ul><li><cite>完本小说</cite>[仙侠]
        <a class="biaoti" href="book-8.html">云海续篇</a><a class="zuozhe">青山</a></li></ul></div>
        <a class="pageBtn">1</a><a class="pageBtn" href="/search.html?page=2&searchword=青山">2</a>`)
    }
    if (url.pathname === '/toplist.html') {
      const tabs = ['周', '月'].map((period, index) => `<li class="bang_btn_li"><a class="btn">${period}</a>
        <ul class="bang"><li><div class="li_title"><a href="book-${index + 9}.html">${period}榜作品</a></div>
        <div class="li_txt"><p>作者：青山<br>类型：仙侠<br>状态：完结</p></div></li></ul></li>`)
      return new Response(`<div class="list"><p class="bang_name">点击榜</p><ul>${tabs.join('')}</ul></div>`)
    }
    if (url.pathname === '/category.html' || url.pathname === '/ranking.php') {
      const second = url.searchParams.get('pageNum') === '2'
      const pagination = second
        ? '<a class="on">2</a>'
        : '<a class="on">1</a><a title="下一页" href="/category.html?pageNum=2">下一页</a>'
      return new Response(`<table class="yuepiaobang"><tbody><tr><td class="fenlei">[仙侠]</td>
        <td class="shuming">${second ? '<a href="book-13.html">江上月</a>' : '<a href="book-7.html">云海来信</a>'}</td>
        <td class="author">青山</td><td class="update">2026-12-24 12:30:00</td></tr></tbody></table>
        ${url.pathname === '/category.html'
          ? pagination
          : ''}`)
    }
  }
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
  if (!['alicesw', 'appprobe3'].includes(window.preview.id) || (!reply && url.pathname !== '/api/v1/comments'))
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
