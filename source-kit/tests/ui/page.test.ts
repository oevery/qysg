// @vitest-environment node
import type { HTMLButtonElement, HTMLElement } from 'happy-dom'
import { runInNewContext } from 'node:vm'
import { action, avatar, bookIntro, button, chapterComments, chapterTag, commentBubble, communityPage, field, form, formatDateTime, image, input, page, paragraph, row, select, stack, tabs, text, user } from '@oevery/qysg-source-kit/ui'
import { Window } from 'happy-dom'
import { expect, it, vi } from 'vitest'
import { installApp } from '../../src/app/install'
import { cleanText } from '../../src/index'

it('清理空行并保留组合表情，简介按数据展示元信息、正文和完整导航', () => {
  const summary = ' \u200B甲\r\n \n乙\r👩‍💻 '
  expect(cleanText(summary)).toBe('甲\n乙\n👩‍💻')
  const { html } = bookIntro({
    summary,
    meta: ['<评分>', null, 0],
    tags: [
      { label: ' ' },
      { label: '都市' },
      { label: '成长' },
    ],
    fields: [
      { label: '<作者>', value: 'A&B', url: 'javascript:bad' },
      { label: '分类', value: ' ' },
    ],
  })
  expect(html.match(/border-left/g)).toHaveLength(3)
  expect(html).toContain('&lt;评分&gt; · 0')
  expect(html).toContain('甲<br>乙<br>👩‍💻')
  expect(html).toContain('&lt;作者&gt;</b>&ensp;A&amp;B')
  expect(html).toContain('<b>标签</b>&ensp;都市</span> ')
  expect(html).toContain('>成长</span>')
  expect(html).not.toMatch(/text-indent|<small>|分类|javascript:/)
  expect(bookIntro({
    summary: '\n ',
    tags: [
      { label: ' ' },
    ],
  })).toEqual({ html: '' })
})

it('无屏宽时章末按钮使用默认画布，未知评论数时省略', () => {
  const svg = chapterComments({ count: 10000, action: 'open()' }).split(',')[1]
  expect(atob(svg)).toMatch(/viewBox="0 0 360 46".*9999\+/s)
  expect(chapterComments({ action: 'open()' })).toBe('')
})

it('目录保留站点时间和零字数，省略无效日期', () => {
  expect(chapterTag({ publishedAt: '2026-12-08T15:22:10+08:00', wordCount: 4546 })).toBe('4,546 字 · 2026-12-08 15:22')
  expect(chapterTag({ publishedAt: '2026-02-29', wordCount: 0 })).toBe('0 字')
  expect(formatDateTime('2026-01-01')).toBe('2026-01-01')
})

it('安装即能执行缓存气泡脚本，参数只解码一次，拒绝原型方法', async () => {
  const input = '中文,\'\n%22</script>'
  const bubble = commentBubble({
    count: 2,
    action: action('read', input),
  })
  const { js: script } = JSON.parse(bubble.match(/,(\{.*\})" \/>$/)![1])
  const callHandler = vi.fn()
  const scope = {
    flutter_inappwebview: { callHandler },
  }
  vi.stubGlobal('window', scope)
  try {
    installApp({
      id: 'ui',
      name: 'ui',
      url: 'https://example.org',
      operations: {},
      actions: {
        read: (ctx, title) => ctx.browser.sheet({ title, url: 'https://example.org' }),
      },
    })
    await runInNewContext(script, scope)
    expect(callHandler).toHaveBeenCalledWith('startBrowserDp', 'https://example.org', input)
    await runInNewContext(action('toString'), scope)
    expect(callHandler).toHaveBeenCalledWith('showToast', expect.any(String))
  }
  finally {
    vi.unstubAllGlobals()
  }
})

function mount(dom: Window, html: string) {
  dom.document.head.innerHTML = html.split('<head>')[1].split('</head>')[0]
  dom.document.body.innerHTML = html.split('<body>')[1].split('<script')[0]
  runInNewContext(html.split('<script type="text/javascript">')[1].split('</script>')[0], { document: dom.document, window: dom, URL })
}

it('通用页面组合嵌套片段，区分头像和封面，单选项随表单提交', async () => {
  const dom = new Window()
  const { document } = dom
  try {
    const html = page({
      title: '书籍',
      body: tabs([
        {
          id: 'book',
          label: '详情',
          content: row([
            image('https://example.org/cover', '封面'),
            stack([
              false,
              null,
              undefined,
              ['<简介>', '正文'].map(paragraph),
            ]),
            avatar(undefined, '读者'),
            user('作者', '/avatar.jpg'),
          ]),
        },
        {
          id: 'options',
          label: '选项',
          content: form([
            field('搜索', input({ name: 'query' })),
            select({
              name: 'order',
              label: '排序',
              options: { latest: '最新' },
            }),
          ]),
        },
      ], 'options'),
    })
    mount(dom, html)
    expect(html).toContain('.fields .entry')
    expect(document.querySelector<HTMLElement>('[data-tab="options"]')?.hidden).toBe(false)
    const data = new dom.FormData(document.querySelector('form')!)
    expect(data.get('order')).toBe('latest')
    document.querySelector<HTMLButtonElement>('nav button')!.click()
    expect(document.querySelector<HTMLElement>('[data-tab="book"]')?.hidden).toBe(false)
    expect(document.querySelector('img')?.matches('.avatar')).toBe(false)
    expect(document.querySelector('.avatar')?.textContent).toBe('读')
    expect(document.querySelector('.row')?.textContent).toBe('<简介>正文读作者')
  }
  finally {
    await dom.happyDOM.close()
  }
})

it('嵌套 Tab 仅外层吸顶，只通知实际展示的面板，切换时保留页面滚动位置', async () => {
  const dom = new Window()
  try {
    const scroll = vi.spyOn(dom, 'scrollTo')
    const shown = vi.fn()
    Object.assign(dom, { shown })
    mount(dom, page({
      title: '作品信息',
      body: tabs([
        {
          id: 'book',
          label: '作品',
          content: text('正文'),
        },
        {
          id: 'extra',
          label: '更多',
          content: tabs([
            {
              id: 'author',
              label: '作者',
              content: text('作者'),
            },
            {
              id: 'related',
              label: '推荐',
              content: text('推荐'),
            },
          ]),
        },
      ]),
      script: `
        for (const panel of document.querySelectorAll('[data-tab]'))
          panel.addEventListener('qysg:show', () => window.shown(panel.dataset.tab))
      `,
    }))
    expect(shown.mock.calls.flat()).toEqual(['book'])
    const buttons = dom.document.querySelectorAll<HTMLButtonElement>('nav button')
    buttons[1].click()
    const [outer, inner] = dom.document.querySelectorAll('nav')
    expect(dom.getComputedStyle(outer).position).toBe('sticky')
    expect(dom.getComputedStyle(inner).position).toBe('static')
    buttons[3].click()
    buttons[0].click()
    buttons[1].click()
    expect(shown.mock.calls.flat()).toEqual([
      'book',
      'extra',
      'author',
      'related',
      'book',
      'extra',
      'related',
    ])
    expect(scroll).not.toHaveBeenCalled()
  }
  finally {
    await dom.happyDOM.close()
  }
})

it('不同面板的独立表单保留各自的同名分段选值', async () => {
  const dom = new Window()
  try {
    const options = { latest: '最新', hot: '热门' }
    const sortForm = (value: string) => form(select({
      name: 'sort',
      label: '排序',
      options,
      value,
    }))
    mount(dom, page({
      title: '排序',
      body: tabs([
        {
          id: 'books',
          label: '书籍',
          content: sortForm('latest'),
        },
        {
          id: 'comments',
          label: '评论',
          content: sortForm('hot'),
        },
      ]),
    }))
    const [books, comments] = dom.document.querySelectorAll('form')
    expect(new dom.FormData(books).get('sort')).toBe('latest')
    expect(new dom.FormData(comments).get('sort')).toBe('hot')
    dom.document.querySelectorAll<HTMLButtonElement>('nav button')[1].click()
    comments.querySelectorAll('input')[0].click()
    expect(new dom.FormData(comments).get('sort')).toBe('latest')
    expect(new dom.FormData(books).get('sort')).toBe('latest')
  }
  finally {
    await dom.happyDOM.close()
  }
})

it('显式空插槽不请求评论，评论页按面板恢复滚动，排序下拉切换后从首页加载', async () => {
  const dom = new Window()
  try {
    const loadComments = vi.fn().mockResolvedValue({ items: [] })
    Object.assign(dom, { loadComments })
    const scroll = vi.spyOn(dom, 'scrollTo')
    mount(dom, communityPage({
      title: '社区',
      tabs: [
        { id: 'about', content: null },
        { id: 'profile', content: undefined },
        {
          id: 'book',
          sorts: {
            newest: '最新',
            hot: '热门',
            likes: '点赞',
            replies: '回复',
          },
        },
      ],
    }))
    dom.scrollTo(0, 320)
    const nav = dom.document.querySelectorAll<HTMLButtonElement>('nav button')
    nav[1].click()
    expect(loadComments).not.toHaveBeenCalled()
    expect(scroll).toHaveBeenLastCalledWith(0, 0)
    nav[2].click()
    await vi.waitFor(() => expect(dom.document.querySelector('.empty')).not.toBeNull())
    expect(loadComments).toHaveBeenCalledWith(expect.objectContaining({ sort: 'newest' }))
    const picker = dom.document.querySelector('select')!
    picker.value = 'replies'
    picker.dispatchEvent(new dom.Event('change', { bubbles: true }))
    expect(loadComments).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'replies', page: 1 }))
    nav[0].click()
    expect(scroll).toHaveBeenLastCalledWith(0, 320)
  }
  finally {
    await dom.happyDOM.close()
  }
})

it('脚本可直接绑定评论页的自定义控件，切换后保留状态且评论只加载一次', async () => {
  const dom = new Window()
  try {
    const loadComments = vi.fn().mockResolvedValue({ items: [] })
    Object.assign(dom, { loadComments })
    mount(dom, communityPage({
      title: '社区',
      tabs: [
        {
          id: 'extra',
          content: button('预览', { action: 'preview' }),
        },
        {
          id: 'book',
          sorts: { hot: '热门' },
        },
      ],
      script: `
        const preview = document.querySelector('[data-action="preview"]')
        preview.onclick = () => { preview.textContent = '已预览' }
      `,
    }))
    const nav = dom.document.querySelectorAll<HTMLButtonElement>('nav button')
    dom.document.querySelector<HTMLButtonElement>('[data-action="preview"]')!.click()
    expect(loadComments).not.toHaveBeenCalled()
    nav[1].click()
    await vi.waitFor(() => expect(dom.document.querySelector('.empty')?.textContent).toBe('暂无评论'))
    expect(loadComments).toHaveBeenCalledWith(expect.objectContaining({ id: 'book', sort: 'hot' }))
    nav[0].click()
    expect(dom.document.querySelector<HTMLButtonElement>('[data-action="preview"]')?.textContent).toBe('已预览')
    nav[1].click()
    expect(loadComments).toHaveBeenCalledTimes(1)
  }
  finally {
    await dom.happyDOM.close()
  }
})

it('独立页面按需切换 Tab，静态回复只展示内嵌内容，动态回复按父评论加载', async () => {
  const dom = new Window()
  const content = '</script><img src=x>'
  try {
    const loadComments = vi.fn()
      .mockResolvedValueOnce({
        items: [
          {
            id: '4',
            author: '读者',
            content: '动态评论',
            replyCount: 2,
            replies: [
              { id: '5', author: '作者', content: '预览' },
            ],
          },
        ],
      })
      .mockResolvedValue({ items: [] })
    Object.assign(dom, { loadComments })
    const html = communityPage({
      title: '社区',
      tabs: [
        {
          id: 'paragraph',
          comments: [
            {
              id: '1',
              author: '读者',
              content,
              replyCount: 2,
            },
            {
              id: '2',
              author: '读者',
              content: '另一条',
              replyCount: 3,
              replies: [
                { id: '3', author: '作者', content: '回复正文' },
              ],
            },
          ],
        },
        {
          id: 'extra',
          label: '扩展',
          content: text('人物志'),
        },
        {
          id: 'chapter',
          sorts: { latest: '最新', hot: '最热' },
        },
      ],
    })
    mount(dom, html)
    expect(dom.document.querySelector('article p')?.textContent).toBe(content)
    expect(dom.document.querySelector('article img')).toBeNull()
    const replies = dom.document.querySelectorAll<HTMLButtonElement>('article button')
    expect(replies).toHaveLength(1)
    expect(replies[0].textContent).toBe('展开 1 条回复')
    replies[0].click()
    expect(dom.document.querySelector('.responses p')?.textContent).toBe('回复正文')
    dom.document.querySelectorAll<HTMLButtonElement>('nav button')[1].click()
    expect(dom.document.querySelector('section:not([hidden])')?.textContent).toBe('人物志')
    expect(loadComments).not.toHaveBeenCalled()
    dom.document.querySelectorAll<HTMLButtonElement>('nav button')[2].click()
    await vi.waitFor(() => expect(dom.document.querySelector('fieldset:disabled')).toBeNull())
    expect(loadComments).toHaveBeenCalledWith(expect.objectContaining({ sort: 'latest', page: 1 }))
    dom.document.querySelector<HTMLButtonElement>('section:not([hidden]) article button')!.click()
    expect(loadComments).toHaveBeenLastCalledWith(expect.objectContaining({ parent: '4', page: 1 }))
    dom.document.querySelectorAll('input')[1].click()
    expect(loadComments).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'hot', page: 1 }))
  }
  finally {
    await dom.happyDOM.close()
  }
})
