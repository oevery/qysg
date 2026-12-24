import { extractContent, q } from '@oevery/qysg-source-kit'
import { expect, it, vi } from 'vitest'

it('正文的排除选择器以独立容器为界，图片回调不改变祖先的匹配范围', () => {
  const article = q('<main class="book"><article>甲<span class="noise">乙</span></article></main>').find('article')
  const exclude = '.book .noise'
  expect(extractContent(article, { exclude })).toBe('甲乙')
  expect(extractContent(article, {
    exclude,
    image: {
      resolve: (_, src) => src,
    },
  })).toBe('甲乙')
  expect(extractContent(article, { exclude: 'article .noise' })).toBe('甲')
})

it('探测产物隔离挂载，筛选、翻页、原生详情与设置回传', async () => {
  const frame = document.createElement('iframe')
  frame.srcdoc = await (await fetch('/playground/dist/preview.html')).text()
  document.body.append(frame)
  const host = () => frame.contentDocument!
  const page = () => host().querySelector('iframe')?.contentDocument
  const button = (label: string) => Array.from(page()?.querySelectorAll('button') ?? []).find(item => !item.closest('dialog:not([open])') && item.textContent?.includes(label))!
  const wait = (label: string) => vi.waitFor(() => expect(button(label)).toBeTruthy(), { timeout: 5000 })
  function select(label: string) {
    const screens = host().querySelector<HTMLSelectElement>('#screens')!
    screens.value = Array.from(screens.options).find(option => option.text === label)!.value
    screens.dispatchEvent(new Event('change'))
  }
  try {
    await wait('加载更多')
    button('筛选').click()
    button('科幻').click()
    button('取消').click()
    expect(button('筛选').textContent).toBe('筛选')
    button('筛选').click()
    button('科幻').click()
    await vi.waitFor(() => expect(button('科幻').getAttribute('aria-pressed')).toBe('true'))
    button('确认').click()
    await wait('科幻 ×')
    button('科幻 ×').click()
    await vi.waitFor(() => expect(button('清除筛选')).toBeUndefined())
    await wait('加载更多')
    page()!.querySelector<HTMLButtonElement>('[data-book]')!.click()
    await vi.waitFor(() => expect(host().querySelector('output')?.textContent).toContain('第一章'))
    host().querySelector<HTMLDialogElement>('#message')!.close()
    button('江远').click()
    await vi.waitFor(() => expect(page()!.querySelector<HTMLButtonElement>('[name=scope]')!.value).toBe('author'))
    expect(page()!.querySelector<HTMLInputElement>('[name=keyword]')!.value).toBe('江远')
    await vi.waitFor(() => expect(page()?.querySelectorAll('[data-book]')).toHaveLength(8))
    select('显示设置')
    await wait('恢复默认')
    button('页面主题').click()
    page()!.querySelector<HTMLButtonElement>('dialog[open] [value=深色]')!.click()
    await vi.waitFor(() => expect(decodeURIComponent(page()!.querySelector('span[hidden]')!.textContent!)).toContain('深色'))
    host().querySelector<HTMLButtonElement>('#save')!.click()
    await vi.waitFor(() => expect(page()?.documentElement.dataset.theme).toBe('dark'))
    select('翻页重试')
    await wait('加载更多')
    button('加载更多').click()
    await wait('点击重试')
    expect(page()?.querySelectorAll('[data-book]')).toHaveLength(8)
    button('点击重试').click()
    await vi.waitFor(() => expect(page()?.querySelectorAll('[data-book]')).toHaveLength(16), { timeout: 3000 })
  }
  finally {
    frame.remove()
  }
}, 20000)
