import { mount } from '@oevery/qysg-source-kit/ui'
import { afterEach, expect, it, vi } from 'vitest'
import Comments from '../../src/pixiv/pages/comments.tsx'
import Discover from '../../src/pixiv/pages/discover.tsx'

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'))
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

function work(id: string) {
  return {
    id,
    title: `投稿${id}`,
    userName: '作者',
    userId: '4',
    language: 'zh-cn',
  }
}

async function openPage(input: unknown, reply: (url: URL) => unknown) {
  const root = document.createElement('main')
  root.id = 'qysg-page'
  root.dataset.page = 'discover'
  root.dataset.input = JSON.stringify(input)
  document.body.append(root)
  const callHandler = async (name: string, method: string, url: string) => {
    if (name !== 'http')
      return null
    const target = new URL(url)
    const body = reply(target)
    return {
      data: JSON.stringify(target.pathname === '/ranking.php'
        ? body
        : { error: false, body }),
      body: '',
      method,
      headers: {},
      statusCode: body === null
        ? 503
        : 200,
      statusMessage: '',
    }
  }
  vi.stubGlobal('flutter_inappwebview', { callHandler })
  await mount({ discover: Discover }, { id: 'pixiv', name: 'Pixiv', url: 'https://www.pixiv.net' }, 'test')
}

const books = () => Array.from(document.querySelectorAll('[data-book]'), el => el.textContent)
const urls = () => Array.from(document.querySelectorAll<HTMLElement>('[data-book]'), el => el.dataset.book)
const artwork = (id: number) => `https://www.pixiv.net/artworks/${id}`

function button(label: string) {
  return Array.from(document.querySelectorAll('button')).find(el =>
    el.textContent?.includes(label) || el.getAttribute('aria-label') === label)
}

async function click(label: string) {
  const target = await vi.waitFor(() => {
    const el = button(label)
    if (!el || el.disabled)
      throw new Error(`找不到可用按钮：${label}`)
    return el
  })
  target.click()
}

it('作品评论按偏移翻页，展开时按评论 ID 加载作者的贴图回复', async () => {
  const root = document.createElement('main')
  root.id = 'qysg-page'
  root.dataset.page = 'comments'
  root.dataset.sheet = ''
  root.dataset.input = JSON.stringify({ kind: 'novel', id: '17', author: '5' })
  document.body.append(root)
  const replies = vi.fn()
  function page(comment: object, hasNext = false) {
    return Response.json({
      error: false,
      body: {
        comments: [comment],
        hasNext,
      },
    })
  }
  vi.stubGlobal('fetch', async (url: string) => {
    const { pathname, searchParams } = new URL(url)
    if (pathname === '/ajax/novels/comments/replies') {
      replies(searchParams.get('comment_id'), searchParams.get('page'))
      return page({
        id: '8',
        userId: '5',
        userName: '画师',
        stampId: '303',
        replyToUserName: '猫',
      })
    }
    if (pathname === '/ajax/novels/comments/roots' && searchParams.get('novel_id') === '17') {
      const offset = searchParams.get('offset')
      if (offset === '0') {
        return page({
          id: '7',
          userName: '猫',
          comment: '第一条',
          hasReplies: true,
        }, true)
      }
      if (Number(offset) > 0 && offset === searchParams.get('limit'))
        return page({ id: '9', userName: '读者', comment: '第二页' })
    }
    throw new Error(url)
  })
  vi.stubGlobal('flutter_inappwebview', {
    callHandler: async () => null,
  })
  await mount({ comments: Comments }, { id: 'pixiv', name: 'Pixiv', url: 'https://www.pixiv.net' }, 'test')
  await vi.waitFor(() => expect(root.textContent).toContain('第一条'))
  expect(replies).not.toHaveBeenCalled()
  await click('展开回复')
  await vi.waitFor(() => expect(root.textContent).toContain('回复 @猫'))
  expect(root.textContent).toContain('作者')
  expect(root.querySelector<HTMLImageElement>('img[alt="评论图片"]')?.src).toContain('/303_s.jpg')
  expect(replies).toHaveBeenCalledWith('7', '1')
  await click('加载更多')
  await vi.waitFor(() => expect(root.textContent).toContain('第二页'))
  expect(root.textContent).toContain('第一条')
})

it('作者刷新第二步失败保留旧索引和所有已加载作品，重试成功再替换', async () => {
  let refresh = false
  let fail = false
  const novels = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [i + 1, null]))
  await openPage({
    author: { id: '4', channel: 'novel' },
  }, ({ pathname, searchParams }) => {
    if (pathname.endsWith('/profile/all')) {
      return {
        novels: refresh
          ? { 99: null }
          : novels,
        manga: {},
        illusts: {},
      }
    }
    if (pathname.endsWith('/profile/novels')) {
      return fail
        ? null
        : {
            works: Object.fromEntries(searchParams.getAll('ids[]').map(id => [
              id,
              work(id),
            ])),
          }
    }
    return {
      userId: '4',
      name: refresh ? '新名字' : '原名',
    }
  })
  await click('加载更多')
  await vi.waitFor(() => expect(books()).toHaveLength(25))
  const before = books()
  refresh = true
  fail = true
  await click('刷新')
  await vi.waitFor(() => expect(button('重试')).toBeDefined())
  expect(books()).toEqual(before)
  expect(document.querySelector('h1')?.textContent).toBe('原名')
  fail = false
  await click('重试')
  await vi.waitFor(() => expect(books()).toEqual(['投稿99']))
  expect(document.querySelector('h1')?.textContent).toBe('新名字')
})

it('精确标签搜索按日期合并简繁，连续同系列仍能翻页，刷新时重新查询两种语言', async () => {
  let refreshed = false
  await openPage({ tab: 'novel' }, ({ pathname, searchParams }) => {
    if (pathname.endsWith('/discovery')) {
      return {
        novels: [
          {
            ...work('9'),
            tags: ['猫'],
          },
        ],
      }
    }
    if (decodeURIComponent(pathname) !== '/ajax/search/novels/猫' || searchParams.get('s_mode') !== 's_tag_full')
      return null
    const page = searchParams.get('p')!
    const language = searchParams.get('work_lang')
    if (language === 'zh-tw') {
      // 繁中只有一页，继续请求会导致整批加载失败。
      if (page !== '1')
        return null
      const item = {
        ...work(refreshed ? '6' : '5'),
        language,
        createDate: '2026-01-02',
      }
      return {
        novel: {
          data: [item],
          lastPage: 1,
        },
      }
    }
    if (language !== 'zh-cn')
      return null
    const item = page === '4' || refreshed
      ? work(page)
      : {
          ...work(page),
          seriesId: '7',
          seriesTitle: '系列甲',
          createDate: '2026-01-01',
        }
    return {
      novel: {
        data: [item],
        lastPage: 4,
      },
    }
  })
  await click('#猫')
  await vi.waitFor(() => expect(books()).toEqual(['投稿5', '系列甲']))
  for (let page = 2; page <= 4; page++)
    await click('加载更多')
  await vi.waitFor(() => expect(books()).toEqual(['投稿5', '系列甲', '投稿4']))
  refreshed = true
  await click('刷新')
  await vi.waitFor(() => expect(books()).toEqual(['投稿6', '投稿1']))
})

it('插画搜索跳过整页动图后仍能加载下一页的静态作品', async () => {
  await openPage({ tab: 'illust' }, ({ pathname, searchParams }) => {
    if (pathname.endsWith('/discovery')) {
      return {
        illusts: ['5', '6', '7', '8'].map(id => ({
          ...work(id),
          illustType: 0,
        })),
      }
    }
    const page = searchParams.get('p')!
    const item = {
      ...work(page),
      illustType: page === '2'
        ? 2
        : 0,
    }
    return {
      illust: {
        data: [item],
        lastPage: 3,
      },
    }
  })
  const input = document.querySelector<HTMLInputElement>('input[type=search]')!
  input.value = '猫'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  await vi.waitFor(() => expect(urls()).toEqual([
    artwork(1),
  ]))
  await click('加载更多')
  await click('加载更多')
  await vi.waitFor(() => expect(urls()).toEqual([
    artwork(1),
    artwork(3),
  ]))
})

it('榜单首批全部被遮蔽时仍能继续，连续重复的隐藏投稿会停止翻页', async () => {
  await openPage({ tab: 'manga' }, ({ searchParams }) => {
    const page = Number(searchParams.get('p'))
    const rank = {
      illust_id: 1,
      title: '隐藏',
      illust_type: '1',
      is_masked: true,
      user_id: '4',
      rank: 1,
    }
    return {
      contents: [rank],
      next: page + 1,
    }
  })
  await click('加载更多')
  await click('加载更多')
  await vi.waitFor(() => expect(document.body.textContent).toContain('连续两页没有新内容'))
  expect(books()).toEqual([])
  expect(button('加载更多')).toBeUndefined()
})

it('作者连续两批投稿归为同一系列时显示进度，仍可读到更早的单篇', async () => {
  const novels = Object.fromEntries(Array.from({ length: 49 }, (_, i) => [i + 1, null]))
  await openPage({
    author: { id: '4', channel: 'novel' },
  }, ({ pathname, searchParams }) => {
    if (pathname.endsWith('/profile/all'))
      return { novels, manga: {}, illusts: {} }
    if (pathname.endsWith('/user/4'))
      return { userId: '4', name: '作者' }
    const works = Object.fromEntries(searchParams.getAll('ids[]').map(id => [
      id,
      id === '1'
        ? work(id)
        : {
            ...work(id),
            seriesId: '7',
            seriesTitle: '系列甲',
          },
    ]))
    return { works }
  })
  await click('加载更多')
  await vi.waitFor(() => expect(document.body.textContent).toMatch(/48\s*\/\s*49/))
  expect(books()).toEqual(['系列甲'])
  await click('加载更多')
  await vi.waitFor(() => expect(books()).toEqual(['系列甲', '投稿1']))
})

const seriesUrl = 'https://www.pixiv.net/user/4/series/98'

it.each([
  {
    name: '无关系列不补查',
    ids: [3001, 3002],
    expected: [
      artwork(3002),
      artwork(3001),
    ],
    fail: false,
    limit: 0,
  },
  {
    name: '按倒序目录归组，保留夹在系列中的单篇',
    ids: [1, 1025, 1026, 1027],
    expected: [
      seriesUrl,
      artwork(1025),
    ],
    fail: false,
    limit: 3,
  },
  {
    name: '补查失败时未知归属的投稿仍可打开',
    ids: [1, 1026, 1027],
    expected: [
      seriesUrl,
      artwork(1026),
    ],
    fail: true,
    limit: 1,
  },
])('漫画作者页：$name', async ({ ids, expected, fail, limit }) => {
  const extra: string[] = []
  const indexed = [...ids, 4000]
  await openPage({
    author: { id: '4', channel: 'manga' },
  }, ({ pathname, searchParams }) => {
    if (pathname.endsWith('/user/4'))
      return { userId: '4', name: '作者' }
    if (pathname.endsWith('/profile/all')) {
      return {
        novels: {},
        illusts: {},
        manga: Object.fromEntries(indexed.map(id => [id, null])),
        mangaSeries: [
          {
            id: '98',
            title: '旧系列',
            userId: '4',
            firstIllustId: '1027',
            latestIllustId: '1',
            total: 1027,
          },
        ],
      }
    }
    if (pathname.endsWith('/profile/illusts') && searchParams.get('work_category') === 'manga') {
      const works = Object.fromEntries(searchParams.getAll('ids[]').map(id => [
        id,
        {
          ...work(id),
          illustType: 1,
          userId: id === '4000'
            ? '5'
            : '4',
        },
      ]))
      return { works }
    }
    extra.push(pathname)
    if (pathname !== '/ajax/series/98' || fail)
      return null
    const page = Number(searchParams.get('p'))
    const series = Array.from({ length: 12 }, (_, i) => ({
      workId: String((page - 1) * 12 + i + 1),
    }))
    if (page === 1)
      series[1].workId = '1026'
    return {
      page: { seriesId: 98, total: 1027, series },
    }
  })
  await vi.waitFor(() => expect(urls()).toEqual(expected))
  if (fail)
    expect(extra).toContain('/ajax/series/98')
  expect(extra.length).toBeLessThanOrEqual(limit)
})
