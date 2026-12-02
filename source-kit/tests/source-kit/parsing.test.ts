import type { Q } from '../../src/types/html'
import { Window } from 'happy-dom'
import { expect, it } from 'vitest'
import { q } from '../../src/source-kit/html'
import { bookList } from '../../src/source-kit/parsing/books'
import { chapterPages, extractChapters } from '../../src/source-kit/parsing/chapters'
import { extractContent, readContent } from '../../src/source-kit/parsing/content'
import { createRuntime } from '../../src/source-kit/runtime'
import { defineSource } from '../../src/source-kit/source-definition'

const meta = { id: 'composition', name: '组合', url: 'https://example.com' }
const response = (data: string) => ({ data, statusCode: 200, headers: {}, method: 'get', body: '', statusMessage: '' })

it.each(['skip', 'error'] as const)('书单缺字段策略 %s 与合法空列表明确区分', async (invalid) => {
  const source = defineSource({
    ...meta,
    operations: {
      async search(ctx, html) {
        return bookList(ctx, ctx.parsePage(html), item => ({
          name: item.text(),
          bookUrl: item.attr('href'),
        }), { container: 'main', items: 'a', containerField: 'search.list', invalid, itemField: 'search.book' })
      },
    },
  })
  const runtime = createRuntime(source, { transport: {
    async request() { return response('') },
  } })
  expect(await runtime.execute('search', '<main></main>', 1)).toEqual([])
  await expect(runtime.execute('search', '<div></div>', 1)).rejects.toMatchObject({ code: 'parse', context: { field: 'search.list' } })
  const result = runtime.execute('search', '<main><a href="/book">Title</a><a>Broken</a></main>', 1)
  if (invalid === 'error') {
    await expect(result).rejects.toMatchObject({ code: 'parse', context: { field: 'search.book' } })
  }
  else {
    expect(await result).toEqual([{ name: 'Title', bookUrl: '/book', author: '', kind: '', coverUrl: '', intro: '', tocUrl: '', wordCount: '', type: '0', latestChapterTitle: '' }])
  }
})

it('目录分页允许空中间页、保留顺序与去重，并拒绝循环及页数超限', async () => {
  const source = defineSource({
    ...meta,
    operations: {
      async chapter(ctx, url) {
        return chapterPages(ctx, url, { baseUrl: meta.url, container: 'main', items: 'main a', next: document => document.find('link').attr('href') })
      },
    },
  })
  const pages: Record<string, string> = {
    'https://example.com/1': '<main><a href="/a">A</a></main><link href="/2">',
    'https://example.com/2': '<main></main><link href="/3">',
    'https://example.com/3': '<main><a href="/a">A</a><a href="/b">B</a></main>',
  }
  const transport = {
    async request(_method: string, url: string) { return response(pages[url]) },
  }
  const runtime = createRuntime(source, { transport })
  expect((await runtime.execute('chapter', `${meta.url}/1`)).map(({ name, index }) => [name, index])).toEqual([['A', 0], ['B', 1]])
  await expect(createRuntime(source, { transport, maxPages: 1 }).execute('chapter', `${meta.url}/1`)).rejects.toMatchObject({ code: 'budget' })
  pages[`${meta.url}/3`] += '<link href="/1">'
  await expect(runtime.execute('chapter', `${meta.url}/1`)).rejects.toMatchObject({ code: 'pagination' })
})

it('正文排除不修改原页面；失败提示仍不能冒充正文', async () => {
  const source = defineSource({
    ...meta,
    operations: {
      async content(ctx, html) {
        const document = ctx.parsePage(html)
        const result = readContent(ctx, document, 'main', { exclude: '.noise' })
        ctx.require(document.find('.noise').exists(), 'original.preserved')
        return result
      },
    },
  })
  const runtime = createRuntime(source, { transport: {
    async request() { return response('') },
  } })
  expect(await runtime.execute('content', '<main><p>正文<span class="noise">广告</span></p></main>')).toBe('正文')
  await expect(runtime.execute('content', '<main><p>请完成验证</p><span class="noise">广告</span></main>')).rejects.toMatchObject({ code: 'parse', context: { field: 'content.text' } })
  await expect(runtime.execute('content', '<p>无正文容器</p>')).rejects.toMatchObject({ code: 'parse', context: { field: 'content.text' } })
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
        async chapter(ctx, html) {
          return extractChapters(ctx, ctx.parsePage(html), { baseUrl: meta.url, container: 'main', items: 'main a', validation })
        },
      },
    }), { transport: { async request() { return response('') } } })
  }
  await expect(runtime('links').execute('chapter', '<main></main>')).rejects.toMatchObject({ code: 'parse', context: { field: 'chapter.list' } })
  expect(await runtime('links').execute('chapter', '<main><a>缺地址</a></main>')).toEqual([])
  await expect(runtime('named-items').execute('chapter', '<main><a href="/a"></a></main>')).rejects.toMatchObject({ code: 'parse', context: { field: 'chapter.name' } })
  await expect(runtime('named-items').execute('chapter', '<main><a>缺地址</a></main>')).rejects.toMatchObject({ code: 'parse', context: { field: 'chapter.items' } })
  expect(await runtime('container').execute('chapter', '<main></main>')).toEqual([])
  await expect(runtime('container').execute('chapter', '<div></div>')).rejects.toMatchObject({ code: 'parse', context: { field: 'chapter.list' } })
})
