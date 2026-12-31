import { createBook, SourceError } from '@oevery/qysg-source-kit'
import { BookCard, BrowsePage, createPager, ListItem, PagedList, PageHeader, SourceImage, SourceProvider } from '@oevery/qysg-source-kit/ui'
import { render } from 'preact'
import { afterEach, expect, it, vi } from 'vitest'
import { startPage } from '../../src/app/page.ts'

const source = { id: 'test', name: '浏览', url: 'https://test.invalid' }
const book = (name: string) => createBook({ name, bookUrl: `${source.url}/${name}` })

afterEach(() => {
  vi.useRealTimers()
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

it('容忍单页重叠，新增和刷新清零，失败不计入连续重复，达到上限停止追加', async () => {
  const load = vi.fn()
    .mockResolvedValueOnce({
      items: ['甲'],
      hasMore: true,
    })
    .mockResolvedValueOnce({
      items: ['甲'],
      hasMore: true,
    })
    .mockResolvedValueOnce({
      items: ['甲', '乙'],
      hasMore: true,
    })
    .mockResolvedValueOnce({
      items: ['乙'],
      hasMore: true,
    })
    .mockRejectedValueOnce(new SourceError('timeout', { sourceId: 'demo', operation: 'browse' }))
    .mockResolvedValueOnce({
      items: ['甲'],
      hasMore: true,
    })
    .mockResolvedValueOnce({
      items: ['丙'],
      maxPages: 2,
      hasMore: true,
    })
    .mockResolvedValueOnce({
      items: ['丙'],
      hasMore: true,
    })
  const pager = createPager<string>(load, value => value)
  for (let page = 1; page <= 5; page++)
    await pager.next()
  expect(pager.diagnostic).toMatchObject({ page: 5, code: 'timeout', message: '请求超时' })
  expect(pager.failed).toBe(true)
  await pager.next()
  expect(pager.items).toEqual(['甲', '乙'])
  expect(pager.diagnostic).toMatchObject({ page: 5, code: 'pagination' })
  expect(pager.hasMore).toBe(false)
  expect(pager.failed).toBe(false)
  await pager.next()
  await pager.refresh()
  expect(pager.diagnostic).toBeUndefined()
  await pager.next()
  expect(pager.diagnostic).toMatchObject({ page: 2, code: 'budget' })
  await pager.next()
  expect(load.mock.calls.flat()).toEqual([1, 2, 3, 4, 5, 5, 1, 2])
})

it('通用列表提示登录失败并允许原页重试，连续重复后隐藏追加入口', async () => {
  const error = new SourceError('http', {
    sourceId: 'demo',
    operation: 'browse',
    statusCode: 401,
    field: 'secret',
  }, new Error('secret'))
  const load = vi.fn()
    .mockResolvedValueOnce({
      items: ['书'],
      hasMore: true,
    })
    .mockRejectedValueOnce(error)
    .mockResolvedValue({
      items: ['书'],
      hasMore: true,
    })
  render(<PagedList<string> load={load} itemKey={value => value} renderItem={value => value} />, document.body)
  const more = () => document.querySelector<HTMLButtonElement>('.qysg-more')
  await vi.waitFor(() => expect(more()?.textContent).toBe('加载更多'))
  more()!.click()
  await vi.waitFor(() => expect(more()?.textContent).toContain('需要登录'))
  expect(document.body.textContent).not.toContain('secret')
  more()!.click()
  await vi.waitFor(() => expect(more()?.textContent).toBe('加载更多'))
  more()!.click()
  await vi.waitFor(() => expect(document.body.textContent).toContain('连续两页没有新内容'))
  expect(more()).toBeNull()
  expect(load.mock.calls.flat()).toEqual([1, 2, 2, 3])
})

it('通用列表刷新失败保留已加载项与总数，重试成功后替换列表', async () => {
  const load = vi.fn()
    .mockResolvedValueOnce({
      items: ['甲', '甲'],
      total: 3,
      hasMore: true,
    })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({
      items: ['乙'],
      total: 1,
      hasMore: false,
    })
  const root = document.createElement('main')
  document.body.append(root)
  render(
    <PagedList<string>
      load={load}
      itemKey={item => item}
      renderHeader={({ count, total, refresh, loading }) => (
        <PageHeader subtitle={`${count}/${total}`} onRefresh={refresh} loading={loading} />
      )}
      renderItem={item => <ListItem title={item} />}
    />,
    root,
  )
  const refresh = root.querySelector<HTMLButtonElement>('[aria-label="刷新"]')!
  expect(refresh.disabled).toBe(true)
  await vi.waitFor(() => expect(refresh.disabled).toBe(false))
  refresh.click()
  await vi.waitFor(() => expect(root.textContent).toContain('加载失败'))
  expect(root.textContent).toContain('1/3')
  expect(root.textContent).toContain('甲')
  root.querySelector<HTMLButtonElement>('.qysg-more')!.click()
  await vi.waitFor(() => expect(root.textContent).toContain('1/1'))
  expect(root.textContent).toContain('乙')
  expect(root.textContent).not.toContain('甲')
  expect(load.mock.calls).toEqual([
    [1],
    [1],
    [1],
  ])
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
  await startPage(({ root, ...ctx }) => render(
    <SourceProvider value={ctx}>
      <BrowsePage {...{
        search: { mode: 'independent' },
        filters: [
          {
            key: 'kind',
            label: '分类',
            options: { all: '全部' },
          },
        ],
        load,
      }}
      />
    </SourceProvider>,
    root,
  ), source, 'probe')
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
  await vi.waitFor(() => expect(current()).toBe('初始'))
  expect(load).toHaveBeenCalledTimes(3)
  document.querySelector<HTMLButtonElement>('[data-book]')!.click()
  expect(callHandler).toHaveBeenCalledWith('addbook', 'https://test.invalid/初始')
  expect(callHandler.mock.calls.map(call => call[0])).toEqual(['http', 'addbook'])
})

it('带请求头的封面进入视口后加载，按 Referer 隔离缓存并合并相同请求', async () => {
  document.body.innerHTML = '<main id="qysg-page"></main>'
  const observers = new Map<Element, (visible: boolean) => void>()
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private callback: (entries: { isIntersecting: boolean }[]) => void) {}
    observe(target: Element) {
      observers.set(target, visible => this.callback([
        { isIntersecting: visible },
      ]))
    }

    disconnect() {}
  })
  const first = 'https://test.invalid/a'
  const second = 'https://test.invalid/b'
  const referers: string[] = []
  const callHandler = async (name: string, ...args: unknown[]) => {
    if (name !== 'http')
      return null
    const headers = JSON.parse(String(args[3]))
    const referer = headers.referer ?? headers.Referer
    referers.push(referer)
    return {
      data: '',
      body: referer === first
        ? 'YQ=='
        : 'Yg==',
      method: 'get',
      statusCode: 200,
      statusMessage: 'OK',
      headers: {
        'content-type': ['image/png'],
      },
    }
  }
  vi.stubGlobal('flutter_inappwebview', { callHandler })
  const url = 'https://test.invalid/cover.png'
  const image = {
    url,
    headers: { Referer: first },
  }
  await startPage(({ root, ...ctx }) => render(
    <SourceProvider value={ctx}>
      <BookCard book={{
        ...book('封面'),
        coverUrl: image,
      }}
      />
      <SourceImage image={image} />
      <SourceImage image={{
        url,
        headers: { Referer: second },
      }}
      />
      <SourceImage image={url} />
    </SourceProvider>,
    root,
  ), source, 'probe')
  const images = () => Array.from(document.querySelectorAll('img'), img => img.src)
  await vi.waitFor(() => expect(observers.size).toBeGreaterThan(0))
  expect(images()).toEqual([url])
  expect(referers).toEqual([])
  const visible = [
    'data:image/png;base64,YQ==',
    'data:image/png;base64,YQ==',
    'data:image/png;base64,Yg==',
    url,
  ]
  for (const inView of [true, false, true]) {
    for (const observe of observers.values())
      observe(inView)
    await vi.waitFor(() => expect(images()).toEqual(inView
      ? visible
      : [url]))
  }
  expect(referers.sort()).toEqual([first, second])
})

it('手动刷新只重试失败的封面，同地址仍合并请求且失败后不自动循环', async () => {
  document.body.innerHTML = '<main id="qysg-page"></main>'
  vi.stubGlobal('IntersectionObserver', undefined)
  const requests: string[] = []
  let ready = false
  vi.stubGlobal('flutter_inappwebview', {
    async callHandler(name: string, method: string, url: string) {
      if (name !== 'http')
        return null
      requests.push(url)
      const statusCode = ready || url.endsWith('/ok')
        ? 200
        : 403
      return {
        method,
        body: 'YWJj',
        data: '',
        headers: {},
        statusCode,
        statusMessage: '',
      }
    },
  })
  const image = {
    url: `${source.url}/cover`,
    headers: { Referer: source.url },
  }
  await startPage(({ root, ...ctx }) => render(
    <SourceProvider value={ctx}>
      <PageHeader onRefresh={vi.fn()} />
      <SourceImage image={image} alt="待重试" fallback="失败" />
      <SourceImage image={image} alt="待重试" fallback="失败" />
      <SourceImage image={{ ...image, url: `${source.url}/ok` }} alt="正常" />
    </SourceProvider>,
    root,
  ), source, 'probe')
  const loaded = () => Array.from(document.querySelectorAll('img'), img => img.alt)
  await vi.waitFor(() => expect(loaded()).toEqual(['正常']))
  expect(requests.filter(url => url === image.url)).toHaveLength(1)
  requests.length = 0
  ready = true
  document.querySelector<HTMLButtonElement>('button[aria-label="刷新"]')!.click()
  await vi.waitFor(() => expect(loaded()).toEqual(['待重试', '待重试', '正常']))
  expect(requests).toEqual([image.url])
})

it('封面请求挂起时释放队列，刷新重试成功后忽略迟到的原图', async () => {
  vi.useFakeTimers()
  document.body.innerHTML = '<main id="qysg-page"></main>'
  vi.stubGlobal('IntersectionObserver', undefined)
  const pending = Promise.withResolvers<string>()
  let retry = false
  const started: string[] = []
  vi.stubGlobal('flutter_inappwebview', {
    async callHandler(name: string, method: string, url: string) {
      if (name !== 'http')
        return null
      started.push(url)
      const body = retry || url.endsWith('/last')
        ? 'bmV3'
        : await pending.promise
      return {
        method,
        body,
        data: '',
        headers: {},
        statusCode: 200,
        statusMessage: '',
      }
    },
  })
  await startPage(({ root, ...ctx }) => render(
    <SourceProvider value={ctx}>
      <PageHeader onRefresh={vi.fn()} />
      {['a', 'b', 'c', 'd', 'last'].map(id => (
        <SourceImage
          key={id}
          alt={id}
          image={{
            url: `${source.url}/${id}`,
            headers: { Referer: source.url },
          }}
        />
      ))}
    </SourceProvider>,
    root,
  ), source, 'probe')
  await vi.waitFor(() => expect(started).toHaveLength(4))
  await vi.advanceTimersByTimeAsync(15_000)
  await vi.waitFor(() => expect(document.querySelector('img[alt="last"]')).not.toBeNull())
  retry = true
  document.querySelector<HTMLButtonElement>('button[aria-label="刷新"]')!.click()
  await vi.waitFor(() => expect(document.querySelectorAll('img')).toHaveLength(5))
  pending.resolve('b2xk')
  await vi.advanceTimersByTimeAsync(0)
  expect(document.querySelectorAll('img[src$="bmV3"]')).toHaveLength(5)
})

it('打开书籍时拦截连点，慢调用持续提示直到返回，失败后可重试', async () => {
  document.body.innerHTML = '<main id="qysg-page"></main>'
  const pending = Promise.withResolvers<void>()
  const callHandler = vi.fn().mockReturnValueOnce(pending.promise).mockRejectedValueOnce(new Error('offline'))
  vi.stubGlobal('flutter_inappwebview', { callHandler })
  await startPage(({ root, ...ctx }) => render(
    <SourceProvider value={ctx}>
      <BookCard book={book('甲')} />
      <BookCard book={book('乙')} />
    </SourceProvider>,
    root,
  ), source, 'probe')
  const [first, second] = document.querySelectorAll<HTMLButtonElement>('[data-book]')
  const status = () => document.querySelector('[role="status"]')?.textContent
  vi.useFakeTimers()
  first!.click()
  first!.click()
  expect(status()).toBeUndefined()
  await vi.advanceTimersByTimeAsync(300)
  expect(status()).toBe('正在打开书籍…')
  await vi.advanceTimersByTimeAsync(5000)
  expect(status()).toBe('正在打开书籍…')
  second!.click()
  expect(callHandler).toHaveBeenCalledTimes(1)
  pending.resolve()
  await vi.advanceTimersByTimeAsync(0)
  expect(status()).toBeUndefined()
  second!.click()
  await vi.advanceTimersByTimeAsync(300)
  expect(status()).toBe('打开书籍失败，请重试')
  second!.click()
  expect(callHandler).toHaveBeenCalledTimes(3)
})

it('自定义卡片保留扩展内容、作者检索及详情回调', async () => {
  document.body.innerHTML = '<main id="qysg-page"></main>'
  vi.stubGlobal('flutter_inappwebview', {
    callHandler: vi.fn(),
  })
  const item = {
    ...book('来信'),
    author: '白露',
  }
  const open = vi.fn(async () => {})
  const load = vi.fn(async () => ({
    items: [item],
    hasMore: false,
  }))
  await startPage(({ root, ...ctx }) => render(
    <SourceProvider value={ctx}>
      <BrowsePage
        search={{
          scopes: { title: '书名', author: '作者' },
          authorScope: 'author',
        }}
        load={load}
        open={open}
        card={(book, actions) => <BookCard book={book} {...actions}><span>已读</span></BookCard>}
      />
    </SourceProvider>,
    root,
  ), source, 'probe')
  await vi.waitFor(() => expect(document.body.textContent).toContain('已读'))
  document.querySelector<HTMLButtonElement>('[data-book]')!.click()
  expect(open).toHaveBeenCalledWith(expect.anything(), item.bookUrl)
  document.querySelector<HTMLButtonElement>('[aria-label="搜索作者白露"]')!.click()
  await vi.waitFor(() => expect(load).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ keyword: '白露', scope: 'author' })))
})

it.each(['合并', '删除', '清空', '读取失败'] as const)('历史慢读期间立即搜索，按顺序执行%s', async (operation) => {
  document.body.innerHTML = '<main id="qysg-page"></main>'
  let finish!: (data: string | PromiseLike<string>) => void
  const read = new Promise<string>((resolve) => {
    finish = resolve
  })
  const writes: string[][] = []
  const callHandler = vi.fn(async (name: string, key: string, data: string) => {
    if (name === 'cache.get')
      return read
    if (name === 'cache.set' && key === 'qysg.browse.history')
      writes.push(JSON.parse(data).map((item: { word: string }) => item.word))
  })
  vi.stubGlobal('flutter_inappwebview', { callHandler })
  const load = vi.fn(async () => ({ items: [], hasMore: false }))
  await startPage(({ root, ...ctx }) => render(
    <SourceProvider value={ctx}>
      <BrowsePage search={{ only: true, history: true }} load={load} />
    </SourceProvider>,
    root,
  ), source, 'probe')
  await vi.waitFor(() => expect(callHandler).toHaveBeenCalledWith('cache.get', 'qysg.browse.history'))
  const input = document.querySelector<HTMLInputElement>('[name=keyword]')!
  for (const word of ['云海', '来信', '云海']) {
    input.value = word
    input.form!.dispatchEvent(new Event('submit', { cancelable: true }))
  }
  await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(3))
  input.focus()
  await vi.waitFor(() => expect(document.body.textContent).toContain('清空历史'))
  if (operation === '删除')
    document.querySelector<HTMLButtonElement>('[aria-label="删除历史记录 来信"]')!.click()
  if (operation === '清空')
    Array.from(document.querySelectorAll('button')).find(button => button.textContent === '清空历史')!.click()
  const previous = '旧记录 云海 二 三 四 五 六 七 八 九'.split(' ')
  expect(writes).toEqual([])
  if (operation === '读取失败') {
    finish(Promise.reject(new Error('offline')))
    await vi.waitFor(() => expect(document.body.textContent).toContain('读取搜索历史失败'))
    expect(document.body.textContent).toContain('书名 · 来信')
    expect(writes).toEqual([])
    return
  }
  finish(JSON.stringify(previous.map(word => ({ word, scope: 'title' }))))
  const expected = {
    合并: '云海 来信 旧记录 二 三 四 五 六 七 八'.split(' '),
    删除: '云海 旧记录 二 三 四 五 六 七 八'.split(' '),
    清空: [],
  }
  await vi.waitFor(() => expect(writes).toEqual([expected[operation]]))
})

it('动态条件保留有效多选、剔除失效项并隔离上个榜单的迟到结果', async () => {
  document.body.innerHTML = '<main id="qysg-page"></main>'
  vi.stubGlobal('flutter_inappwebview', {
    callHandler: vi.fn(),
  })
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  const requests: string[] = []
  let change!: (board: string, tags: Record<string, string>) => void
  await startPage(({ root, ...ctx }) => {
    change = (board, tags) => render(
      <SourceProvider value={ctx}>
        <BrowsePage
          queryKey={[board]}
          filters={[
            {
              key: 'tags',
              label: '标签',
              multiple: true,
              max: 2,
              options: tags,
            },
          ]}
          load={async (_, query) => {
            const title = [board, query.page, ...query.selections.tags].join('/')
            requests.push(title)
            if (title === '周榜/1/a/b')
              await pending
            return {
              items: [
                book(title),
              ],
              hasMore: false,
            }
          }}
        />
      </SourceProvider>,
      root,
    )
    change('周榜', { a: '甲', b: '乙', c: '丙' })
  }, source, 'probe')
  const current = () => document.querySelector('[data-book]')?.textContent
  const button = (text: string) => Array.from(document.querySelectorAll('button')).find(item => item.textContent?.trim() === text)!
  await vi.waitFor(() => expect(current()).toBe('周榜/1'))
  button('筛选').click()
  button('甲').click()
  await vi.waitFor(() => expect(button('甲').getAttribute('aria-pressed')).toBe('true'))
  button('乙').click()
  await vi.waitFor(() => expect(button('丙').disabled).toBe(true))
  button('确认').click()
  await vi.waitFor(() => expect(requests).toContain('周榜/1/a/b'))
  change('月榜', { b: '乙', c: '丙' })
  await vi.waitFor(() => expect(current()).toBe('月榜/1/b'))
  release()
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(current()).toBe('月榜/1/b')
  expect(requests).toEqual(['周榜/1', '周榜/1/a/b', '月榜/1/b'])
})
