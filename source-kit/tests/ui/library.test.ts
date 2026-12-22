import { createBook } from '@oevery/qysg-source-kit'
import { createPager, libraryPage } from '@oevery/qysg-source-kit/ui'
import { afterEach, expect, it, vi } from 'vitest'
import { startPage } from '../../src/app/page.ts'

const source = { id: 'test', name: '书库', url: 'https://test.invalid' }
const book = (name: string) => createBook({ name, bookUrl: `${source.url}/${name}` })

afterEach(() => {
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

it('重试同一页、合并并发加载、刷新失败保留已有结果', async () => {
  const calls: number[] = []
  const pager = createPager(async (page) => {
    calls.push(page)
    if (calls.length === 2 || calls.length === 4)
      throw new Error('offline')
    return {
      items: page === 1
        ? ['a']
        : ['a', 'b'],
      hasMore: page < 2,
    }
  }, id => id)
  await Promise.all([
    pager.next(),
    pager.next(),
  ])
  await pager.next()
  expect(pager.failed).toBe(true)
  expect(pager.items).toEqual(['a'])
  await pager.next()
  await pager.next()
  await pager.refresh()
  expect(pager.items).toEqual(['a', 'b'])
  await pager.next()
  expect(pager.items).toEqual(['a'])
  expect(calls).toEqual([1, 2, 2, 1, 1])
})

it('前台从原生 HTTP 解析文本，独立搜索忽略迟到响应并还原列表，点击只传书籍标识', async () => {
  document.body.innerHTML = '<main id="qysg-page"></main>'
  const callHandler = vi.fn(async (name: string) => {
    if (name === 'http') {
      return {
        data: '<b>初始</b>',
        body: '',
        headers: {},
        method: 'get',
        statusCode: 200,
        statusMessage: 'OK',
      }
    }
    return null
  })
  vi.stubGlobal('flutter_inappwebview', { callHandler })
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  const load = vi.fn(async (ctx, query) => {
    if (query.keyword === '慢')
      await pending
    const name = query.keyword || (await ctx.fetchPage(source.url)).find('b').text()
    return {
      items: [
        book(name),
      ],
      hasMore: false,
    }
  })
  await startPage(libraryPage({
    search: { mode: 'independent' },
    filters: [
      {
        key: 'kind',
        label: '分类',
        options: { all: '全部' },
      },
    ],
    load,
  }), source, 'probe')
  const current = () => document.querySelector('[data-book]')?.textContent
  await vi.waitFor(() => expect(current()).toBe('初始'))
  const input = document.querySelector<HTMLInputElement>('[name=keyword]')!
  function submit(value: string) {
    input.value = value
    input.form!.dispatchEvent(new Event('submit', { cancelable: true }))
  }
  submit('慢')
  submit('<img onerror=alert(1)>')
  await vi.waitFor(() => expect(current()).toBe('<img onerror=alert(1)>'))
  expect(document.querySelector('img')).toBeNull()
  expect(load.mock.calls[1][1].filters).toEqual({})
  release()
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(current()).toBe('<img onerror=alert(1)>')
  submit('')
  expect(current()).toBe('初始')
  expect(load).toHaveBeenCalledTimes(3)
  document.querySelector<HTMLButtonElement>('[data-book]')!.click()
  expect(callHandler).toHaveBeenCalledWith('addbook', 'https://test.invalid/初始')
  expect(callHandler.mock.calls.map(call => call[0])).toEqual(['http', 'addbook'])
})
