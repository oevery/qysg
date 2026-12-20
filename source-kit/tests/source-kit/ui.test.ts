// @vitest-environment node
import { runInNewContext } from 'node:vm'
import { Window } from 'happy-dom'
import { expect, it, vi } from 'vitest'
import { installApp } from '../../src/app/install'
import { cleanText } from '../../src/index'
import { action, bookIntro, chapterComments, chapterTag, commentBubble, communityPage, formatDateTime, text } from '../../src/ui'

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
    dom.document.body.innerHTML = html.split('<body>')[1].split('<script')[0]
    runInNewContext(html.split('<script type="text/javascript">')[1].split('</script>')[0], { document: dom.document, window: dom, URL })
    expect(dom.document.querySelector('article p')?.textContent).toBe(content)
    expect(dom.document.querySelector('article img')).toBeNull()
    const replies = dom.document.querySelectorAll('article button')
    expect(replies).toHaveLength(1)
    expect(replies[0].textContent).toBe('展开 1 条回复')
    replies[0].click()
    expect(dom.document.querySelector('.responses p')?.textContent).toBe('回复正文')
    dom.document.querySelectorAll('nav button')[1].click()
    expect(dom.document.querySelector('section:not([hidden])')?.textContent).toBe('人物志')
    expect(loadComments).not.toHaveBeenCalled()
    dom.document.querySelectorAll('nav button')[2].click()
    await vi.waitFor(() => expect(dom.document.querySelector('fieldset:disabled')).toBeNull())
    expect(loadComments).toHaveBeenCalledWith(expect.objectContaining({ sort: 'latest', page: 1 }))
    dom.document.querySelector('section:not([hidden]) article button')!.click()
    expect(loadComments).toHaveBeenLastCalledWith(expect.objectContaining({ parent: '4', page: 1 }))
    dom.document.querySelectorAll('input')[1].click()
    expect(loadComments).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'hot', page: 1 }))
  }
  finally {
    await dom.happyDOM.close()
  }
})
