import type { Q } from '../../src/types/html'
import { Window } from 'happy-dom'
import { expect, it, vi } from 'vitest'
import { parseHtml, q, sanitizeHtml } from '../../src/core/html'
import { bookList, createBookDetail } from '../../src/core/parsing/books'
import { chapterPages, extractChapters } from '../../src/core/parsing/chapters'
import { extractContent, readContent, readTextContent } from '../../src/core/parsing/content'
import { createRuntime } from '../../src/core/runtime'
import { defineSource } from '../../src/core/source-definition'
import { contentImage, replacePlaceholders } from '../../src/index'

const meta = { id: 'composition', name: '组合', url: 'https://example.com' }

it('主源缺少 getRootNode 时仍可提取图文并独立复制节点', () => {
  const host = new Window()
  const page = parseHtml('<p>开头</p><img src="/1.jpg"><p>结尾</p>', host.document as unknown as Document)
  Object.defineProperty(page.raw!, 'getRootNode', { value: undefined })
  expect(extractContent(page, { baseUrl: meta.url, imageLayout: 'block' }))
    .toBe('开头\r\n\r\n<img src="https://example.com/1.jpg" />\r\n\r\n结尾')
  const copy = page.clone()
  copy.find('img').raw!.remove()
  expect(page.find('img').exists()).toBe(true)
})

function response(data: string) {
  return {
    data,
    statusCode: 200,
    headers: {},
    method: 'get',
    body: '',
    statusMessage: '',
  }
}

it('占位符按名称精确匹配，保留未知项且不重复替换插入值', () => {
  const template = '{{book.id}}/{{bookXid}}/{{filter[tag]}}/%7B%7Bpage%7D%7D'
  expect(replacePlaceholders(template, {
    'book.id': 123,
    'filter[tag]': '{{page}}',
    'page': 3,
  })).toBe('123/{{bookXid}}/{{page}}/3')
})

it.each(['skip', 'error'] as const)('书单缺字段策略 %s 与合法空列表明确区分', async (invalid) => {
  const source = defineSource({
    ...meta,
    operations: {
      async search(ctx, { keyword: html }) {
        return bookList(ctx, ctx.parsePage(html), item => ({
          name: item.text(),
          bookUrl: item.attr('href'),
        }), {
          container: 'main',
          items: 'a',
          containerField: 'search.list',
          invalid,
          itemField: 'search.book',
        })
      },
    },
  })
  const runtime = createRuntime(source, {
    transport: {
      async request() { return response('') },
    },
  })
  expect(await runtime.execute('search', { keyword: '<main></main>', page: 1 })).toEqual([])
  await expect(runtime.execute('search', { keyword: '<div></div>', page: 1 })).rejects.toMatchObject({
    code: 'parse',
    context: { field: 'search.list' },
  })
  const result = runtime.execute('search', { keyword: '<main><a href="/book">Title</a><a>Broken</a></main>', page: 1 })
  if (invalid === 'error') {
    await expect(result).rejects.toMatchObject({
      code: 'parse',
      context: { field: 'search.book' },
    })
  }
  else {
    expect(await result).toEqual([
      {
        name: 'Title',
        bookUrl: '/book',
        author: '',
        kind: '',
        coverUrl: '',
        intro: '',
        tocUrl: '',
        wordCount: '',
        type: '0',
        latestChapterTitle: '',
      },
    ])
  }
})

it('目录分页允许空中间页、保留顺序与去重，并拒绝循环及页数超限', async () => {
  const source = defineSource({
    ...meta,
    operations: {
      async getChapters(ctx, { tocUrl: url }) {
        return chapterPages(ctx, url, {
          container: 'main',
          items: 'main a',
          next: document => document.find('link').attr('href'),
        })
      },
    },
  })
  const pages: Record<string, string> = {
    'https://example.com/catalog/1': '<main><a href="a">A</a></main><link href="2">',
    'https://example.com/catalog/2': '<main></main><link href="3">',
    'https://example.com/catalog/3': '<main><a href="/catalog/a">A</a><a href="b">B</a></main>',
  }
  const transport = {
    async request(_method: string, url: string) { return response(pages[url]) },
  }
  const runtime = createRuntime(source, { transport })
  const args = { tocUrl: `${meta.url}/catalog/1` }
  expect((await runtime.execute('getChapters', args)).map(({ name, index, chapterId }) => [name, index, chapterId])).toEqual([
    ['A', 0, `${meta.url}/catalog/a`],
    ['B', 1, `${meta.url}/catalog/b`],
  ])
  await expect(createRuntime(source, { transport, maxPages: 1 }).execute('getChapters', args)).rejects.toMatchObject({ code: 'budget' })
  pages[`${meta.url}/catalog/3`] += '<link href="1">'
  await expect(runtime.execute('getChapters', args)).rejects.toMatchObject({ code: 'pagination' })
})

it('目录分开验证页面标记和范围，映射只读一次并保留章节属性', async () => {
  const source = defineSource({
    ...meta,
    operations: {
      async getChapters(ctx, { tocUrl: html }) {
        return extractChapters(ctx, ctx.parsePage(html), {
          baseUrl: meta.url,
          container: 'header',
          within: 'main',
          items: 'li',
          validation: 'named-items',
          map(item, base, index) {
            if (item.matches('.placeholder'))
              return null
            return {
              name: item.text({ exclude: 'span' }),
              chapterId: item.find('a').url(base),
              isVip: item.matches('.vip'),
              tag: String(index),
            }
          },
        })
      },
    },
  })
  const runtime = createRuntime(source, {
    transport: {
      async request() { return response('') },
    },
  })
  const main = '<main><li class="placeholder"></li><li class="vip"><a href="/a">正文<span>标签</span></a></li></main>'
  const header = '<header><li><a href="/nav">导航</a></li></header>'
  expect(await runtime.execute('getChapters', { tocUrl: header + main })).toEqual([
    {
      name: '正文',
      chapterId: `${meta.url}/a`,
      index: 0,
      isVip: true,
      isPay: false,
      isVolume: false,
      tag: '1',
    },
  ])
  for (const tocUrl of [main, header]) {
    await expect(runtime.execute('getChapters', { tocUrl })).rejects.toMatchObject({
      context: { field: 'chapter.list' },
    })
  }
})

it('已知分页可并发读取，按页序去重并使用各页基准，越界和循环在派发前失败', async () => {
  const pages = ['2/', '3/']
  const source = defineSource({
    ...meta,
    operations: {
      async getChapters(ctx, { tocUrl }) {
        return chapterPages(ctx, tocUrl, {
          within: 'main',
          items: 'a',
          pages: first => first.find('main').exists()
            ? pages
            : [],
          concurrency: 2,
          map: (item, base) => ({
            name: item.text(),
            chapterId: item.url(base),
            isPay: item.matches('.paid'),
          }),
        })
      },
    },
  })
  const seen: string[] = []
  const second = Promise.withResolvers<ReturnType<typeof response>>()
  const transport = {
    async request(_method: string, url: string) {
      seen.push(url)
      if (url.endsWith('2/'))
        return second.promise
      if (url.endsWith('3/')) {
        second.resolve(response('<main><a href="a" class="paid">第二章</a></main>'))
        return response('<main><a href="../2/a">重复</a><a href="b">第三章</a></main>')
      }
      return response('<main><a href="a">第一章</a></main>')
    },
  }
  const args = { tocUrl: `${meta.url}/catalog/` }
  const runtime = createRuntime(source, { transport })
  expect(await runtime.execute('getChapters', args)).toMatchObject([
    { name: '第一章', index: 0, chapterId: `${args.tocUrl}a` },
    {
      name: '第二章',
      index: 1,
      chapterId: `${args.tocUrl}2/a`,
      isPay: true,
    },
    { name: '第三章', index: 2, chapterId: `${args.tocUrl}3/b` },
  ])
  expect(seen).toEqual([args.tocUrl, `${args.tocUrl}2/`, `${args.tocUrl}3/`])
  seen.length = 0
  await expect(createRuntime(source, { transport, maxPages: 2 }).execute('getChapters', args)).rejects.toMatchObject({
    code: 'budget',
    context: { field: 'chapter.pages' },
  })
  pages[1] = './2/'
  await expect(runtime.execute('getChapters', args)).rejects.toMatchObject({
    code: 'pagination',
    context: { field: 'chapter.cycle' },
  })
  expect(seen).toEqual([args.tocUrl, args.tocUrl])
})

it('并发目录缺少容器时诊断关联出错页', async () => {
  const runtime = createRuntime(defineSource({
    ...meta,
    operations: {
      getChapters(ctx, { tocUrl }) {
        return chapterPages(ctx, tocUrl, {
          pages: () => ['/2', '/3', '/4'],
          within: 'main',
          items: 'a',
        })
      },
    },
  }), {
    transport: {
      async request(_method, url) {
        return response(url.endsWith('/2')
          ? '<aside>错误页</aside>'
          : '<main><a href="/a">甲</a></main>')
      },
    },
  })
  await expect(runtime.execute('getChapters', { tocUrl: meta.url })).rejects.toMatchObject({
    code: 'parse',
    context: { field: 'chapter.list', requestId: 2 },
  })
})

it.each(['.noise', 'main .noise'])('排除 %s 后校验可见标题，原页仍可查询', async (exclude) => {
  const source = defineSource({
    ...meta,
    operations: {
      async getContent(ctx, { chapterId: html }) {
        const document = ctx.parsePage(html)
        const result = readContent(ctx, document, 'main', { exclude })
        ctx.require(document.find('.noise').exists(), 'original.preserved')
        return result
      },
    },
  })
  const runtime = createRuntime(source, {
    transport: {
      async request() { return response('') },
    },
  })
  expect(await runtime.execute('getContent', { chapterId: '<main><p>正文<span class="noise">广告</span></p></main>' })).toBe('正文')
  expect(await runtime.execute('getContent', { chapterId: '<main><aside class="noise"><h1>访问受限</h1></aside>正文</main>' })).toBe('正文')
  for (const chapterId of [
    '<main><h1>访问<span class="noise">杂字</span>受限</h1>正文</main>',
    '<h1>访问受限</h1><main>正文<span class="noise">广告</span></main>',
  ]) {
    await expect(runtime.execute('getContent', { chapterId })).rejects.toMatchObject({
      context: { field: 'content.text', reason: 'page-notice' },
    })
  }
  await expect(runtime.execute('getContent', { chapterId: '<main><p>请完成验证</p><span class="noise">广告</span></main>' })).rejects.toMatchObject({
    code: 'parse',
    context: { field: 'content.text' },
  })
  await expect(runtime.execute('getContent', { chapterId: '<p>无正文容器</p>' })).rejects.toMatchObject({
    code: 'parse',
    context: { field: 'content.text' },
  })
})

it('保留合法叙述和中文缩进，按规则过滤并独立处理块级边界', () => {
  const article = q('<section>　　甲<span class="ad-note">乙</span><b hidden>干扰</b></section><blockquote>他访问了 example.org。</blockquote><h2>下</h2><ul><li>一</li><li>二</li></ul>')
  const clone = vi.spyOn(article.raw!, 'cloneNode')
  expect(extractContent(article, {
    exclude: '[hidden]',
    sanitize: true,
    filter: { classes: false, adText: false },
    indent: 'preserve',
  })).toBe('　　甲乙\r\n\r\n他访问了 example.org。\r\n\r\n下\r\n\r\n一\r\n\r\n二')
  expect(clone).not.toHaveBeenCalled()
  expect(article.find('b').text()).toBe('干扰')
  expect(extractContent(article, { sanitize: true, exclude: 'b' })).toBe('甲\r\n\r\n下\r\n\r\n一\r\n\r\n二')
})

it('排除与图片回调共用已清理的副本，回调修改不影响原页', () => {
  const page = q('<p><b>噪声</b><img src="a.png"></p>')
  const result = extractContent(page, {
    exclude: 'b',
    image: {
      resolve(el, url) {
        expect(el.parentElement!.querySelector('b')).toBeNull()
        el.remove()
        return url
      },
    },
  })
  expect(result).toBe('<img src="a.png" />')
  expect(page.findAll('b, img')).toHaveLength(2)
})

it('纯文本统一换行并隔离图片标记，HTML 失败保留稳定字段和具体原因', async () => {
  const runtime = createRuntime(defineSource({
    ...meta,
    operations: {
      async getContent(ctx, { chapterId: html }) {
        if (html.startsWith('text:'))
          return readTextContent(ctx, html.slice(5), { lineBreaks: 'paragraph' })
        return readContent(ctx, ctx.parsePage(html), 'main', { exclude: 'aside' })
      },
    },
  }), {
    transport: {
      async request() { return response('') },
    },
  })
  const read = (chapterId: string) => runtime.execute('getContent', { chapterId })
  expect(await read('text:甲\n\n乙\r丙<img src="bad">')).toBe('甲\r\n\r\n乙\r\n\r\n丙＜img src="bad">')
  for (const [html, reason] of [
    ['<section/>', 'container-missing'],
    ['<main> </main>', 'empty'],
    ['<main><aside>干扰</aside></main>', 'empty-after-filter'],
    ['<main>请完成验证</main>', 'notice'],
    ['<title>访问受限</title><main>甲</main>', 'page-notice'],
    ['text:内容读取中', 'notice'],
  ]) {
    await expect(read(html)).rejects.toMatchObject({
      code: 'parse',
      context: { field: 'content.text', reason },
    })
  }
})

it('以页面标记验证页面，同时把书单限制在指定容器', async () => {
  const source = defineSource({
    ...meta,
    operations: {
      async search(ctx, { keyword }) {
        return bookList(ctx, ctx.parsePage(keyword), item => ({
          name: item.text(),
          bookUrl: item.attr('href'),
        }), {
          container: 'header',
          within: 'main',
          items: 'a',
          containerField: 'search.list',
          invalid: 'skip',
        })
      },
    },
  })
  const runtime = createRuntime(source, {
    transport: {
      async request() { return response('') },
    },
  })
  const page = '<header><a href="/menu">导航</a></header><main><a href="/book">书</a></main>'
  expect(await runtime.execute('search', { keyword: page, page: 1 })).toMatchObject([
    { name: '书', bookUrl: '/book' },
  ])
  await expect(runtime.execute('search', { keyword: '<header></header>', page: 1 })).rejects.toMatchObject({
    context: { field: 'search.list' },
  })
})

it('详情缺目录时报告目录字段，不从书籍地址推导', async () => {
  const source = defineSource({
    ...meta,
    operations: {
      async getBook(ctx, { bookUrl }) {
        return createBookDetail(ctx, { name: '书名', bookUrl, tocUrl: '' })
      },
    },
  })
  const runtime = createRuntime(source, {
    transport: {
      async request() { return response('') },
    },
  })
  await expect(runtime.execute('getBook', { bookUrl: `${meta.url}/book` })).rejects.toMatchObject({
    context: { field: 'book.tocUrl' },
  })
})

it('保留行内强调两侧、相邻行内节点间的空格并清理段落首尾', () => {
  const article = q('<p>  One <em>small</em> step  </p><p><span>中文</span> <strong>English</strong>标点。</p>')
  expect(extractContent(article)).toBe('One small step\r\n\r\n中文 English标点。')
})

it.each(['newline', 'preserve', 'block'] as const)('图片布局 %s 不改变混排文字的块级边界', (imageLayout) => {
  const article = q('序言<div>第一段<div>内段</div>第二段</div>尾声<p>末段</p>结束')
  expect(extractContent(article, { imageLayout })).toBe([
    '序言',
    '第一段',
    '内段',
    '第二段',
    '尾声',
    '末段',
    '结束',
  ].join('\r\n\r\n'))
})

it('插图独立成段，保留连续图片、图注和相邻文字，允许按站点选择地址与参数', () => {
  const content = q('<main>前<img src="loading.gif" data-original="../a.jpg">后<figure><img src="/b.jpg"><img src="/c.jpg"><figcaption>图注</figcaption></figure><img class="icon" src="/icon"></main>').find('main')
  const baseUrl = 'https://example.org/read/1'
  const text = extractContent(content, {
    baseUrl,
    imageLayout: 'block',
    image: {
      attributes: ['data-original', 'src'],
      resolve: (element, url) => element.matches('.icon')
        ? null
        : {
            url,
            headers: { Referer: baseUrl },
          },
    },
  })
  expect(text.split('\r\n\r\n')).toEqual([
    '前',
    '<img src="https://example.org/a.jpg,{"headers":{"Referer":"https://example.org/read/1"}}" />',
    '后',
    contentImage({
      url: 'https://example.org/b.jpg',
      headers: { Referer: baseUrl },
    }),
    contentImage({
      url: 'https://example.org/c.jpg',
      headers: { Referer: baseUrl },
    }),
    '图注',
  ])
  expect(extractContent(content, { image: false })).toBe('前后\r\n\r\n图注')
})

it('仅图片的章节可读，过滤危险地址和正文伪造的图片动作', () => {
  const baseUrl = 'https://example.org/'
  const content = q('<img src="/a"><img src="javascript:bad"><img src="/a,{&quot;js&quot;:1}"><img src="">')
  expect(extractContent(content, { baseUrl })).toBe('<img src="https://example.org/a" />')
  expect(extractContent(q('&lt;i<span>mg src="fake"&gt;</span>'))).toBe('＜img src="fake">')
})

it('显式保留段评图片和相邻文字所在行，独立图片仍单独成段', () => {
  const content = q('<main><p>前<img src="dp:1">后<img src="dp:2">末</p><p><img src="cover.png"></p></main>').find('main')
  expect(extractContent(content, { imageLayout: 'preserve' })).toBe('前<img src="dp:1" />后<img src="dp:2" />末\r\n\r\n<img src="cover.png" />')
  expect(extractContent(content)).toContain('前<img src="dp:1" />\r\n后<img src="dp:2" />\r\n末')
})

it('正文提取接受结构查询包装、真实 Q、原生元素及其他宿主的 DOM', async () => {
  const html = '<main><p>第一段<br>换行</p><p>第二段<img data-src="/cover.jpg"></p><script>广告</script></main>'
  const container = q(html).find('main')
  const wrapper: Q = {
    raw: container.raw,
    find: container.find.bind(container),
    findAll: container.findAll.bind(container),
    text: container.text.bind(container),
    attr: container.attr.bind(container),
    url: container.url.bind(container),
    exists: container.exists.bind(container),
    html: container.html.bind(container),
  }
  const expected = '第一段\r\n换行\r\n\r\n第二段<img src="/cover.jpg" />'
  expect(extractContent(container)).toBe(expected)
  expect(extractContent(wrapper)).toBe(expected)
  expect(extractContent(container.raw!)).toBe(expected)
  expect(extractContent(q('').find('main'))).toBe('')
  expect(extractContent({ ...wrapper, raw: null })).toBe('')
  const host = new Window()
  try {
    host.document.body.innerHTML = html
    expect(extractContent(host.document.querySelector('main') as unknown as Element)).toBe(expected)
  }
  finally {
    await host.happyDOM.close()
  }
})

it('请求原文即调试，访问页面时再构建，脚本和样式之间的正文可读', async () => {
  const html = '<title>标题</title><script>1</script ><p>甲</p><script>2</script><style>x{}</style ><p>乙</p><style>y{}</style>'
  const debug = vi.fn()
  const calls = vi.spyOn(document, 'createElement')
  const runtime = createRuntime(defineSource({
    ...meta,
    operations: {
      async getHelp(ctx) {
        const result = await ctx.requestPage(meta.url, { debugType: 'content' })
        expect(result.response.text).toBe(html)
        expect(debug).toHaveBeenCalledWith('content', html)
        expect(calls).not.toHaveBeenCalled()
        expect(result.page.find('title').text()).toBe('标题')
        expect(result.page.findAll('script, style')).toHaveLength(0)
        expect(result.page).toBe(result.page)
        return result.page.findAll('p').map(row => row.text()).join('')
      },
    },
  }), {
    document,
    debug,
    transport: {
      async request() { return response(html) },
    },
  })
  try {
    expect(await runtime.execute('getHelp')).toBe('甲乙')
    expect(debug).toHaveBeenCalledOnce()
    expect(sanitizeHtml(html)).toBe('<title>标题</title><p>甲</p><p>乙</p>')
  }
  finally {
    calls.mockRestore()
  }
})

it('预处理也清除嵌套模板独立片段中的脚本和样式', () => {
  const page = parseHtml('<TEMPLATE>甲<script>噪声</script><TEMPLATE>乙<style>噪声</style></TEMPLATE></TEMPLATE>')
  const outer = page.find('template').raw as HTMLTemplateElement
  expect(outer.content.textContent).toBe('甲')
  expect(outer.content.querySelector('template')!.content.textContent).toBe('乙')
})

it('扩展查询区分直接文本和段落，副本编辑与排除互不影响', () => {
  const page = q('<meta property="og:title" content="书名"><meta name="author" content="甲"><section><h1> 书名 <small>更新</small></h1><p>上<em>中</em><br>下</p><p>尾</p></section>')
  const title = page.find('h1')
  expect(page.meta('og:title')).toBe('书名')
  expect(page.meta('author')).toBe('甲')
  expect(title.ownText()).toBe('书名')
  expect(title.closest('section').matches('section')).toBe(true)
  expect(page.find('section').text({ exclude: 'small, em', layout: 'paragraphs' })).toBe('书名\n\n上\n下\n\n尾')
  expect(title.text({ exclude: 'small' })).toBe('书名')
  const copy = title.clone()
  copy.find('small').raw?.remove()
  expect(copy.text()).toBe('书名')
  expect(title.text()).toBe('书名 更新')
  expect(page.find('missing').clone().closest('div').exists()).toBe(false)
})

it('查询字段读取保留原文本、首个非空属性和显式地址基准', () => {
  const document = q('<img src="" data-src="../cover.jpg"><a href="relative"> 标题 </a><span data-id="  " data-fallback="fallback"></span>')
  const cover = document.find('img')
  expect(cover.attr('src', 'data-src')).toBe('../cover.jpg')
  expect(cover.url('https://example.com/books/1/', 'src', 'data-src')).toBe('https://example.com/books/cover.jpg')
  expect(document.find('a').url('https://another.example/catalog/')).toBe('https://another.example/catalog/relative')
  expect(document.find('a').text()).toBe('标题')
  expect(document.find('span').attr('data-id', 'data-fallback')).toBe('  ')
  expect(cover.exists()).toBe(true)
  const missing = document.find('missing')
  expect(missing.exists()).toBe(false)
  expect(missing.attr('src', 'data-src')).toBe('')
  expect(missing.url(meta.url)).toBe('')
})

it('单页目录保留原始链接、逐条名称与分页容器的不同检查策略', async () => {
  function runtime(validation: 'links' | 'named-items' | 'container') {
    return createRuntime(defineSource({
      ...meta,
      operations: {
        async getChapters(ctx, { tocUrl: html }) {
          return extractChapters(ctx, ctx.parsePage(html), {
            baseUrl: meta.url,
            container: 'main',
            items: 'main a',
            validation,
          })
        },
      },
    }), {
      transport: {
        async request() { return response('') },
      },
    })
  }
  await expect(runtime('links').execute('getChapters', { tocUrl: '<main></main>' })).rejects.toMatchObject({
    code: 'parse',
    context: { field: 'chapter.list' },
  })
  expect(await runtime('links').execute('getChapters', { tocUrl: '<main><a>缺地址</a></main>' })).toEqual([])
  await expect(runtime('named-items').execute('getChapters', { tocUrl: '<main><a href="/a"></a></main>' })).rejects.toMatchObject({
    code: 'parse',
    context: { field: 'chapter.name' },
  })
  await expect(runtime('named-items').execute('getChapters', { tocUrl: '<main><a>缺地址</a></main>' })).rejects.toMatchObject({
    code: 'parse',
    context: { field: 'chapter.items' },
  })
  expect(await runtime('container').execute('getChapters', { tocUrl: '<main></main>' })).toEqual([])
  await expect(runtime('container').execute('getChapters', { tocUrl: '<div></div>' })).rejects.toMatchObject({
    code: 'parse',
    context: { field: 'chapter.list' },
  })
})

it('图片参数按标准 JSON 往返，脚本不能闭合标签', () => {
  expect(contentImage('data:image/png;base64,AAAA')).toBe('<img src="data:image/png;base64,AAAA" />')
  expect(contentImage('https://example.com/image?a=1&b=2')).toBe('<img src="https://example.com/image?a=1&b=2" />')
  const options = {
    headers: { Referer: 'https://example.com/a,b' },
    imageDecode: false,
    js: `open("中文", 'a\\b')\n// </img>`,
  }
  const tag = contentImage({ url: '/a%2Cb', ...options })
  expect(tag).not.toContain('</img>')
  expect(JSON.parse(tag.match(/,(\{.*\})" \/>$/)![1])).toEqual(options)
  expect(() => contentImage({ url: '/a,b', imageDecode: true })).toThrow('image.url')
  expect(() => contentImage('/a"b')).toThrow('image.url')
})
