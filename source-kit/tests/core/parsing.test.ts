import type { Q } from '../../src/types/html'
import { Window } from 'happy-dom'
import { expect, it } from 'vitest'
import { q } from '../../src/core/html'
import { bookList, createBookDetail } from '../../src/core/parsing/books'
import { chapterPages, extractChapters } from '../../src/core/parsing/chapters'
import { extractContent, readContent } from '../../src/core/parsing/content'
import { createRuntime } from '../../src/core/runtime'
import { defineSource } from '../../src/core/source-definition'
import { contentImage, replacePlaceholders } from '../../src/index'

const meta = { id: 'composition', name: '组合', url: 'https://example.com' }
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

it('正文排除不修改原页面；失败提示仍不能冒充正文', async () => {
  const source = defineSource({
    ...meta,
    operations: {
      async getContent(ctx, { chapterId: html }) {
        const document = ctx.parsePage(html)
        const result = readContent(ctx, document, 'main', { exclude: '.noise' })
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
  await expect(runtime.execute('getContent', { chapterId: '<main><p>请完成验证</p><span class="noise">广告</span></main>' })).rejects.toMatchObject({
    code: 'parse',
    context: { field: 'content.text' },
  })
  await expect(runtime.execute('getContent', { chapterId: '<p>无正文容器</p>' })).rejects.toMatchObject({
    code: 'parse',
    context: { field: 'content.text' },
  })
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
