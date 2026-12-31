import { SourceError } from '@oevery/qysg-source-kit'
import { CommunityPage, Rating, Tabs } from '@oevery/qysg-source-kit/ui'
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  render(null, document.body)
  vi.restoreAllMocks()
})

function select(index: number) {
  act(() => document.querySelectorAll<HTMLButtonElement>('nav button')[index].click())
}

it('自定义面板保留嵌套内容，表单默认值可提交，站点文本按原文显示', () => {
  const content = ['<简介>', '正文'].map(value => <p key={value}>{value}</p>)
  render(
    <Tabs
      initial="settings"
      items={[
        { id: 'book', label: '书籍', content },
        { id: 'settings', label: '选项', content: <form><input name="sort" value="latest" /></form> },
      ]}
    />,
    document.body,
  )
  expect(new FormData(document.querySelector('form')!).get('sort')).toBe('latest')
  select(0)
  expect(document.querySelector('[data-tab="book"]')?.textContent).toBe('<简介>正文')
})

it('嵌套面板只在可见时通知，外层吸顶并保留选择', () => {
  const onShow = vi.fn()
  const inner = (
    <Tabs
      onShow={onShow}
      items={[
        { id: 'author', label: '作者', content: null },
        { id: 'related', label: '推荐', content: null },
      ]}
    />
  )
  render(
    <Tabs items={[
      { id: 'book', label: '作品', content: null },
      { id: 'extra', label: '更多', content: inner },
    ]}
    />,
    document.body,
  )
  expect(onShow).not.toHaveBeenCalled()
  select(1)
  expect(Array.from(document.querySelectorAll('nav'), nav => nav.style.position)).toEqual(['sticky', 'static'])
  select(3)
  select(0)
  select(1)
  expect(onShow.mock.calls.flat()).toEqual(['author', 'related', 'related'])
})

it('不同面板的同名字段保留独立值', () => {
  const form = (value: string) => <form><input name="sort" defaultValue={value} /></form>
  render(
    <Tabs items={[
      {
        id: 'book',
        label: '书籍',
        content: form('latest'),
      },
      {
        id: 'comments',
        label: '书评',
        content: form('hot'),
      },
    ]}
    />,
    document.body,
  )
  select(1)
  const [first, second] = document.querySelectorAll('form')
  second.querySelector('input')!.value = 'likes'
  select(0)
  expect(new FormData(first).get('sort')).toBe('latest')
  expect(new FormData(second).get('sort')).toBe('likes')
})

it('空面板不加载评论，记录滚动，切换排序重新请求第一页', async () => {
  const load = vi.fn().mockResolvedValue({ items: [], more: false })
  const scroll = vi.spyOn(window, 'scrollTo')
  render(
    <Tabs
      restoreScroll
      items={[
        { id: 'empty', label: '简介', content: null },
        { id: 'book', label: '书评', content: <CommunityPage load={load} sorts={{ newest: '最新', hot: '热门' }} /> },
      ]}
    />,
    document.body,
  )
  expect(load).not.toHaveBeenCalled()
  window.scrollTo(0, 320)
  select(1)
  await vi.waitFor(() => expect(load).toHaveBeenCalledWith(expect.objectContaining({ sort: 'newest', page: 1 })))
  document.querySelector<HTMLButtonElement>('[aria-haspopup=dialog]')!.click()
  document.querySelector<HTMLButtonElement>('dialog[open] [value=hot]')!.click()
  await vi.waitFor(() => expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'hot', page: 1 })))
  select(0)
  expect(scroll).toHaveBeenLastCalledWith(0, 320)
})

it('重复切换保留自定义控件和已加载的评论', async () => {
  const load = vi.fn().mockResolvedValue({ items: [], more: false })
  render(
    <Tabs items={[
      { id: 'extra', label: '扩展', content: <input /> },
      { id: 'book', label: '书评', content: <CommunityPage load={load} /> },
    ]}
    />,
    document.body,
  )
  document.querySelector('input')!.value = '草稿'
  select(1)
  await vi.waitFor(() => expect(document.body.textContent).toContain('暂无评论'))
  select(0)
  expect(document.querySelector('input')!.value).toBe('草稿')
  select(1)
  expect(load).toHaveBeenCalledTimes(1)
})

it('动态评论追加解析失败保留总数，重试后展示页数限制', async () => {
  const error = new SourceError('parse', { sourceId: 'demo', operation: 'action', field: 'secret' })
  const load = vi.fn()
    .mockResolvedValueOnce({
      items: [
        { id: 'a', author: '甲', content: '一楼' },
      ],
      more: true,
      total: 5,
      maxPages: 2,
    })
    .mockRejectedValueOnce(error)
    .mockResolvedValueOnce({
      items: [
        { id: 'b', author: '乙', content: '二楼' },
      ],
      more: true,
    })
  render(<CommunityPage load={load} />, document.body)
  const more = () => document.querySelector<HTMLButtonElement>('.qysg-more')
  await vi.waitFor(() => expect(more()?.textContent).toBe('加载更多'))
  more()!.click()
  await vi.waitFor(() => expect(more()?.textContent).toBe('重试'))
  expect(document.body.textContent).toContain('页面解析失败')
  expect(document.body.textContent).toContain('全部评论 · 5')
  expect(document.body.textContent).toContain('一楼')
  more()!.click()
  await vi.waitFor(() => expect(document.body.textContent).toContain('二楼'))
  expect(document.body.textContent).toContain('已达到加载页数上限')
  expect(document.body.textContent).not.toContain('页面解析失败')
  expect(more()).toBeNull()
  expect(load.mock.calls.map(([query]) => query.page)).toEqual([1, 2, 2])
})

it('静态回复展示内嵌文本，动态回复按父评论加载', async () => {
  const reply = { id: '5', author: '作者', content: '回复正文' }
  const comment = {
    id: '4',
    author: '读者',
    content: '</script><img src=x>',
    replyCount: 2,
    replies: [reply],
  }
  const load = vi.fn().mockResolvedValueOnce({
    items: [comment],
    more: false,
  }).mockResolvedValue({
    items: [
      { ...reply, content: '更新后的回复' },
      { id: '6', author: '访客', content: '第二条回复' },
    ],
    more: false,
  })
  render(<CommunityPage comments={[comment]} />, document.body)
  expect(document.querySelector('img')).toBeNull()
  expect(document.body.textContent).toContain('全部评论 · 1')
  expect(document.body.textContent).not.toContain('回复正文')
  const replies = document.querySelector('button')!
  expect(replies.textContent).toBe('展开 1 条回复')
  act(() => replies.click())
  expect(document.body.textContent).toContain('回复正文')
  render(<CommunityPage load={load} />, document.body)
  await vi.waitFor(() => expect(document.querySelector('article button')).toBeTruthy())
  document.querySelector<HTMLButtonElement>('article button')!.click()
  await vi.waitFor(() => expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ parent: '4', page: 1 })))
  const toggle = document.querySelector<HTMLButtonElement>('article button')!
  expect(Array.from(document.querySelectorAll('article article p'), el => el.textContent)).toEqual(['更新后的回复', '第二条回复'])
  expect(toggle.textContent).toBe('收起回复')
  act(() => toggle.click())
  expect(toggle.textContent).toBe('展开 2 条回复')
  act(() => toggle.click())
  expect(load).toHaveBeenCalledTimes(2)
})

it('纯图评论加载失败后可重试原图', () => {
  const url = 'https://example.org/stamp.jpg'
  const comment = {
    id: '1',
    author: '读者',
    content: '',
    images: [url],
  }
  render(<CommunityPage comments={[comment]} />, document.body)
  const photo = () => document.querySelector<HTMLImageElement>('img[alt="评论图片"]')
  act(() => {
    photo()!.dispatchEvent(new Event('error'))
  })
  const retry = Array.from(document.querySelectorAll('button')).find(button => button.textContent?.includes('重试'))
  act(() => retry!.click())
  expect(photo()?.src).toBe(url)
})

it('长评按实际高度展开，再次收起保留原文', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(144)
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(240)
  const content = '短句\n'.repeat(10)
  render(
    <CommunityPage comments={[
      { id: '1', author: '读者', content },
    ]}
    />,
    document.body,
  )
  await vi.waitFor(() => expect(document.querySelector('button')?.textContent).toBe('展开全文'))
  const toggle = document.querySelector('button')!
  act(() => toggle.click())
  expect(document.querySelector('p')!.textContent).toBe(content)
  act(() => toggle.click())
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(document.querySelector('p')!.textContent).toBe(content)
})

it('单面板省略导航，拒绝空白和重复的面板 ID', () => {
  const tab = { id: 'only', label: '常规', content: '设置' }
  render(<Tabs items={[tab]} />, document.body)
  expect(document.querySelector('nav')).toBeNull()
  expect(document.body.textContent).toBe('设置')
  expect(() => render(<Tabs items={[tab, tab]} />, document.body)).toThrow('tabs.id')
  expect(() => render(
    <Tabs items={[
      { ...tab, id: ' ' },
    ]}
    />,
    document.body,
  )).toThrow('tabs.id')
})

it('只读评分按满分换算，保留零分并省略无效与缺失评分', () => {
  render(
    <>
      <CommunityPage comments={[
        { id: 'a', author: '甲', content: '未评分' },
        {
          id: 'b',
          author: '乙',
          content: '零分',
          rating: { value: 0 },
        },
        {
          id: 'c',
          author: '丙',
          content: '十分制',
          rating: { value: 8.6, max: 10 },
        },
      ]}
      />
      <Rating value={4.5} compact />
      <Rating value={-1} />
      <Rating value={6} />
      <Rating value={Number.NaN} />
      <Rating value={1} max={0} />
      <Rating value={1} max={Number.POSITIVE_INFINITY} />
    </>,
    document.body,
  )
  const ratings = document.querySelectorAll('[role=img]')
  expect(ratings).toHaveLength(3)
  expect(ratings[0].getAttribute('aria-label')).toBe('评分 0 分，满分 5 分')
  expect(ratings[1].getAttribute('aria-label')).toBe('评分 8.6 分，满分 10 分')
  expect(ratings[2].textContent).toBe('★ 4.5')
  expect(document.querySelector('button')).toBeNull()
})
