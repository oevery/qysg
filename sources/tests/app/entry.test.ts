// @vitest-environment node

import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createContext, runInContext, runInNewContext } from 'node:vm'
import { action, defineSource, percentEncodeGBK } from '@oevery/qysg-source-kit'
import { Window } from 'happy-dom'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Http } from '../../../source-kit/src/app/bridge'
import { NATIVE_IDENTITY_SCRIPT, SESSION_GET_SCRIPT } from '../../../source-kit/src/app/native'
import { replayTransport } from '../../../source-kit/src/node/run'
import { integrationTimeout, runNode } from '../../../source-kit/tests/node/process'
import { recommended } from '../seeds/alicesw'
import { assertRecordedResult, recordedCases } from '../sources/recorded'

const root = fileURLToPath(new URL('../../', import.meta.url))
const pages: Window[] = []
let outputDir: string
let distBefore: string

function distFingerprint() {
  const hash = createHash('sha256')
  function visit(path: string) {
    const stat = statSync(path, { bigint: true })
    hash.update(path).update(String(stat.ino)).update(String(stat.mtimeNs))
    if (stat.isDirectory()) {
      for (const name of readdirSync(path).sort())
        visit(join(path, name))
    }
    else {
      hash.update(readFileSync(path))
    }
  }
  const dist = join(root, 'dist')
  if (!existsSync(dist))
    return 'absent'
  visit(dist)
  return hash.digest('hex')
}

beforeAll(() => {
  vi.stubEnv('QYSG_BASE_URL', undefined)
  distBefore = distFingerprint()
  outputDir = mkdtempSync(join(tmpdir(), 'qysg-app-runtime-'))
  const result = runNode([
    '--import',
    'tsx',
    'node_modules/@oevery/qysg-source-kit/bin/qysg.mjs',
    'build',
    '--outdir',
    outputDir,
  ], root)
  expect(result.status, `${result.stdout}${result.stderr}`).toBe(0)
  // 旧站仅用于离线验证 GBK 表单和分页目录的实际 App 封装。
  const legacy = runNode([
    '--import',
    'tsx',
    'node_modules/@oevery/qysg-source-kit/bin/qysg.mjs',
    '--project',
    'tests/fixtures/po18x/legacy',
    'build',
    '--outdir',
    join(outputDir, 'legacy'),
  ], root)
  expect(legacy.status, `${legacy.stdout}${legacy.stderr}`).toBe(0)
}, integrationTimeout)

afterEach(async () => {
  vi.unstubAllGlobals()
  await Promise.all(pages.splice(0).map(page => page.happyDOM.close()))
})

afterAll(() => {
  vi.unstubAllEnvs()
  if (outputDir)
    rmSync(outputDir, { recursive: true, force: true })
})

function response(data: string, statusCode = 200) {
  return {
    data,
    statusCode,
    headers: {},
    method: 'get',
    body: '',
    statusMessage: '',
  }
}

function loadPage(
  id: string,
  request: (...args: unknown[]) => unknown = () => response(''),
  delayed = false,
  initialCache: Record<string, string> = {},
  load?: ReturnType<typeof replayTransport>['load'],
) {
  const dom = new Window()
  pages.push(dom)
  const scope: Record<string, any> = {
    document: dom.document,
    Node: dom.Node,
    URL,
    URLSearchParams,
    atob,
    btoa,
    console,
    setTimeout: dom.setTimeout.bind(dom),
    clearTimeout: dom.clearTimeout.bind(dom),
    addEventListener: dom.addEventListener.bind(dom),
  }
  scope.window = scope
  const availableAtReady: string[][] = []
  const cache = new Map(Object.entries(initialCache))
  const callHandler = vi.fn(async (name: string, ...args: unknown[]) => {
    if (name === 'cache.get')
      return cache.get(String(args[0])) ?? null
    if (name === 'cache.set')
      return cache.set(String(args[0]), String(args[1]))
    if (name === 'cache.remove')
      return cache.delete(String(args[0]))
    if (name === 'utf8ToGbkUrlEncoded')
      return percentEncodeGBK(String(args[0]))
    if (name === 'base64encode')
      return Buffer.from(String(args[0])).toString('base64')
    if (name === 'CookieJar') {
      availableAtReady.push(Object.keys(scope).filter(key => typeof scope[key] === 'function'))
    }
    if (name === 'webview' && load) {
      if (String(args[1]).startsWith(SESSION_GET_SCRIPT) || String(args[1]).startsWith(NATIVE_IDENTITY_SCRIPT))
        return null
      return load({
        headers: JSON.parse(String(args[4])),
        url: String(args[0]),
        script: String(args[1]),
      })
    }
    return name === 'http'
      ? request(...args)
      : null
  })
  if (!delayed)
    scope.flutter_inappwebview = { callHandler }

  const html = readFileSync(id === 'legacy-po18x'
    ? join(outputDir, 'legacy/html/po18x.html')
    : join(outputDir, 'html', `${id}.html`), 'utf8')
  const context = createContext(scope)
  for (const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g))
    runInContext(script[1], context)

  return {
    scope,
    context,
    callHandler,
    availableAtReady,
    ready() {
      scope.flutter_inappwebview = { callHandler }
      dom.dispatchEvent(new dom.Event('flutterInAppWebViewPlatformReady'))
    },
  }
}

function readyWith(...operations: string[]) {
  return [
    expect.arrayContaining([
      'search',
      'info',
      'chapter',
      'content',
      'getfinds',
      'gethelp',
      'callbackjs',
      ...operations,
    ]),
  ]
}

describe('正式 HTML 与真实桥接的运行时边界', () => {
  it('正式构建在临时目录输出完整索引，默认 dist 内容和修改状态保持不变', () => {
    expect(distFingerprint()).toBe(distBefore)
    const ids = [
      'alicesw',
      'fqsk',
      'pixiv',
      'po18x',
      'yaoluku',
    ]
    expect(readdirSync(join(outputDir, 'html')).sort()).toEqual(ids.map(id => `${id}.html`))
    const jsonFiles = [...ids, 'all'].map(id => `${id}.json`).sort()
    expect(readdirSync(join(outputDir, 'json')).sort()).toEqual(jsonFiles)
    const all: { html: string }[] = JSON.parse(readFileSync(join(outputDir, 'json', 'all.json'), 'utf8'))
    expect(all).toHaveLength(ids.length)
    for (const id of ids) {
      const single = JSON.parse(readFileSync(join(outputDir, 'json', `${id}.json`), 'utf8'))
      expect(single).toHaveLength(1)
      expect(single[0].html).toBe(`https://qysg.pages.dev/html/${id}`)
      expect(all.find(item => item.html === single[0].html)).toEqual(single[0])
    }
  })

  it('定义书源不会在浏览器导入阶段注册函数', () => {
    const target: Record<string, unknown> = {}
    vi.stubGlobal('window', target)
    const source = {
      id: 'pure',
      name: '纯定义',
      url: 'https://example.com',
      operations: {
        search: async () => [],
      },
    }
    expect(defineSource(source)).toBe(source)
    expect(target).toEqual({})
  })

  it.each(['fqsk', 'alicesw', 'yaoluku', 'po18x'])('%s 在完整入口安装后才通知原生', async (id) => {
    const page = loadPage(id)
    expect(page.availableAtReady).toEqual(readyWith('find'))
    expect(await page.scope.gethelp()).toContain(id === 'po18x'
      ? '作者：笔名'
      : '作者:')
    expect(await page.scope.callbackjs('saveRead', '{}')).toBe(false)
  })

  async function expectPixivAuthor(script: string, channel: string) {
    const fresh = loadPage('pixiv')
    await runInContext(script, fresh.context)
    const call = fresh.callHandler.mock.calls.findLast(([name]) => name === 'startBrowser')!
    const doc = fresh.scope.document.implementation.createHTMLDocument('')
    doc.documentElement.innerHTML = Buffer.from(String(call[1]).split(',')[1], 'base64').toString('utf8')
    const root = doc.getElementById('qysg-page')
    expect(root.dataset.page).toBe('discover')
    expect(JSON.parse(root.dataset.input)).toEqual({
      author: { id: '42', channel },
    })
  }

  async function expectPixivComments(script: string, kind: string, id: string) {
    const fresh = loadPage('pixiv')
    await runInContext(script, fresh.context)
    const [, origin, html] = fresh.callHandler.mock.calls.find(([name]) => name === 'startBrowserDpwithHtml')!
    expect(origin).toBe('https://www.pixiv.net')
    const doc = fresh.scope.document.implementation.createHTMLDocument('')
    doc.documentElement.innerHTML = String(html)
    const root = doc.getElementById('qysg-page')
    expect(root.dataset.page).toBe('comments')
    expect(JSON.parse(root.dataset.input)).toMatchObject({ kind, id, author: '42' })
  }

  it.each([
    ['novel', 'novel/show.php?id=', undefined],
    ['manga', 'artworks/', 1],
    ['illust', 'artworks/', 0],
  ] as const)('pixiv %s 的作者和评论动作在新实例打开对应频道和投稿', async (channel, path, illustType) => {
    const page = loadPage('pixiv', (_, url) => {
      const { pathname } = new URL(String(url))
      const body = pathname.endsWith('/pages')
        ? [
            {
              urls: { regular: 'https://i.pximg.net/a.jpg' },
            },
          ]
        : {
            id: pathname.split('/').at(-1),
            title: '猫',
            userId: '42',
            userName: '作者',
            description: '原有简介',
            commentOff: 0,
            illustType,
            content: '正文',
          }
      return response(JSON.stringify({ error: false, body }))
    })
    const prefix = `https://www.pixiv.net/${path}`
    const { intro } = JSON.parse(await page.scope.info(`${prefix}7`))
    expect(intro).toContain('原有简介')
    await expectPixivAuthor(intro.match(/作者[^<]*@onclick:([^<]+)/)[1], channel)
    const kind = channel === 'novel'
      ? 'novel'
      : 'illust'
    await expectPixivComments(intro.match(/评论[^<]*@onclick:([^<]+)/)[1], kind, '7')
    const content: string = await page.scope.content(`${prefix}8`)
    expect(content).toContain(channel === 'novel'
      ? '正文'
      : 'https://i.pximg.net/a.jpg')
    const actions = Array.from(content.matchAll(/<img [^>]*?,(\{[^>]+\})"/g), match => JSON.parse(match[1]).js).filter(Boolean)
    if (illustType === 0) {
      expect(actions).toHaveLength(0)
      return
    }
    expect(actions).toHaveLength(1)
    await expectPixivComments(actions[0], kind, '8')
  })

  it('pixiv 使用原生 CookieJar，网页登录后重新检查当前会话', async () => {
    let loggedIn = false
    const page = loadPage('pixiv', (_, url) => {
      if (new URL(String(url)).pathname !== '/ajax/settings/self')
        throw new Error('意外的登录检查请求')
      return loggedIn
        ? response('{"error":false,"body":{"id":"1"}}')
        : response('{"error":true}', 400)
    })
    expect(page.availableAtReady).toEqual(readyWith('getloginurl', 'login'))
    expect(page.callHandler).toHaveBeenCalledWith('CookieJar', true)
    expect(await page.scope.getloginurl()).toBe('https://accounts.pixiv.net/login')
    expect(await page.scope.login()).toBe(false)
    loggedIn = true
    expect(await page.scope.login()).toBe(true)
  })

  it('延迟平台事件只通知一次，通知时函数已经可用', () => {
    const page = loadPage('fqsk', undefined, true)
    expect(page.availableAtReady).toEqual([])
    page.ready()
    page.ready()
    expect(page.availableAtReady).toEqual(readyWith('find'))
  })

  it.each([
    ['alicesw', 'https://www.alicesw.com/api/v1/books/47802', '明月传'],
    ['yaoluku', 'https://www.yaoluku.com/book/3571/', '我有墙头千千万'],
    ['po18x', 'https://www.po18dd.com/info/75125.html', '赌 （校园，1V1）'],
  ])('%s 迁移后详情通过实际 HTML，失败保持 App 兜底及诊断', async (id, url, name) => {
    const fixture = readFileSync(new URL(`../fixtures/${id}/${id === 'alicesw'
      ? 'info-live-response-2.json'
      : 'info-live-response-1.html'}`, import.meta.url), 'utf8')
    const success = loadPage(id, () => response(fixture))
    expect(JSON.parse(await success.scope.info(url)).name).toBe(name)
    expect(success.scope.http).toBeUndefined()
    for (const bad of [
      null,
      response('unavailable', 503),
    ]) {
      const failure = loadPage(id, () => bad)
      expect(await failure.scope.info(url)).toBe('{}')
      const log = failure.callHandler.mock.calls.find(([handler]) => handler === 'log')!
      expect(JSON.parse(log[1] as string)).toMatchObject({
        sourceId: id,
        code: bad === null
          ? 'response'
          : 'http',
      })
    }
  })

  it.each([
    ['alicesw', `${recommended}/api/v1/search/books?q=A%26B%2BC%23D&sort=relevance&page=1&page_size=12&zh=hans`, ''],
    ['yaoluku', 'https://www.yaoluku.com/search/', 'searchkey=A%26B%2BC%23D&searchtype=all'],
    ['po18x', 'https://www.po18dd.com/modules/article/search.php', 'searchtype=articlename&searchkey=A%26B%2BC%23D'],
  ])('%s 实际 HTML 的特殊关键词请求没有截断', async (id, url, body) => {
    const fixture = readFileSync(new URL(`../fixtures/${id}/${id === 'alicesw'
      ? 'search-live-response-1.json'
      : 'search-live-response-1.html'}`, import.meta.url), 'utf8')
    const page = loadPage(id, () => response(id === 'po18x'
      ? fixture.replace('>我的</b>', '>A&amp;B+C#D</b>')
      : fixture))
    expect(JSON.parse(await page.scope.search('A&B+C#D', 1)).length).toBeGreaterThan(0)
    const call = page.callHandler.mock.calls.find(([name]) => name === 'http')!
    expect(call.slice(0, 4)).toEqual([
      'http',
      body ? 'post' : 'get',
      url,
      body,
    ])
  })

  it('po18x 缺少编码构造器时仍按 GBK 发送中文和特殊字符', async () => {
    const page = loadPage('legacy-po18x', () => response('<div class="searchresult"></div>'))
    await page.scope.search('我的 A+B&%', 1)
    const call = page.callHandler.mock.calls.find(([name]) => name === 'http')
    expect(call?.[3]).toBe('s=%CE%D2%B5%C4%20A%2BB%26%25&type=articlename')
  })

  it('po18x 实际 HTML 拒绝不可表示字符与循环目录，不返回部分成功', async () => {
    const encoding = loadPage('legacy-po18x')
    expect(await encoding.scope.search('A🙂B', 1)).toBe('[]')
    const log = encoding.callHandler.mock.calls.find(([name]) => name === 'log')!
    expect(JSON.parse(log[1] as string).code).toBe('encoding')
    expect(encoding.callHandler.mock.calls.some(([name]) => name === 'http')).toBe(false)
    let requests = 0
    const cycle = loadPage('legacy-po18x', () => {
      requests++
      return response(`<ul class="chapters"><li><a href="/read/1">第一章</a></li></ul><div class="page"><a href="/catalog/${requests === 1
        ? 'b'
        : 'a'}">下一页</a></div>`)
    })
    expect(await cycle.scope.chapter('https://wap.po18x.vip/catalog/a')).toBe('[]')
    expect(requests).toBe(2)
    const error = cycle.callHandler.mock.calls.find(([name]) => name === 'log')!
    expect(JSON.parse(error[1] as string)).toMatchObject({ code: 'pagination', field: 'chapter.cycle' })
  })

  it('po18x 实际 HTML 不依赖 Array.at，并保留最后一个下一页链接的语义', async () => {
    const chapter = '<ul class="chapters"><li><a href="/read/1">第一章</a></li></ul>'
    for (const pagination of [
      '',
      '<div class="page"><a href="/wrong">下一页</a><a href="/last">下一页</a></div>',
      '<div class="page"><a href="/wrong">下一页</a><a>下一页</a></div>',
    ]) {
      const urls: unknown[] = []
      const page = loadPage('legacy-po18x', (_method, url) => {
        urls.push(url)
        return response(urls.length === 1
          ? chapter + pagination
          : '<ul class="chapters"><li><a href="/read/2">第二章</a></li></ul>')
      })
      runInContext('delete Array.prototype.at', page.context)
      const chapters: { name: string }[] = JSON.parse(await page.scope.chapter('https://wap.po18x.vip/catalog/a'))
      expect(chapters.map(item => item.name)).toEqual(pagination.includes('/last')
        ? ['第一章', '第二章']
        : ['第一章'])
      expect(urls).toEqual(pagination.includes('/last')
        ? ['https://wap.po18x.vip/catalog/a', 'https://wap.po18x.vip/last']
        : ['https://wap.po18x.vip/catalog/a'])
      expect(page.callHandler.mock.calls.some(([name]) => name === 'log')).toBe(false)
    }
  })

  it('alicesw 只读取当前章，缓存章末按钮和简介各自只加载对应评论', async () => {
    const site = 'https://www.alicesw.com'
    const page = loadPage('alicesw')
    page.callHandler.mockImplementation(async (handler, method) => {
      if (handler === 'getWidth')
        return 820
      if (handler !== 'http')
        return null
      if (method === 'post') {
        return response(JSON.stringify({
          data: { token: 'test' },
        }))
      }
      return response(JSON.stringify({
        data: {
          chapter: { chapter_no: 52384192, title: '第二章', comment_count: 2 },
          can_read: true,
          content: '<p>目\u200B标</p><p><img src="/a.jpg"></p><p>下段</p>',
        },
      }))
    })
    const url = `${site}/read/52384192`
    const content = await page.scope.content(url, `${site}/books/766346?private=1`)
    const [, svg, options] = content.match(/^目标\r\n\r\n<img src="https:\/\/www\.alicesw\.homes\/a\.jpg" \/>\r\n\r\n下段\r\n<img src="data:image\/svg\+xml;base64,([^,]+),(\{.*\})" \/>$/)
    expect(atob(svg)).toContain('viewBox="0 0 820 46"')
    expect(atob(svg)).toContain(' 2</text>')
    expect(content).not.toContain('private')
    const detail = loadPage('alicesw', () => response(JSON.stringify({
      data: { id: 47802, book_no: 766346, title: '书名' },
    })))
    const { intro } = JSON.parse(await detail.scope.info(`${site}/api/v1/books/47802`))
    const bookAction = intro.match(/@onclick:([^<]+)<\/button>/)[1]
    for (const [script, label, name, kind, id] of [
      [
        JSON.parse(options).js,
        '章评',
        '第二章',
        'chapter',
        '52384192',
      ],
      [
        bookAction,
        '书评',
        '书名',
        'book',
        '47802',
      ],
    ]) {
      const fresh = loadPage('alicesw')
      const fetchComments = vi.fn(async (_url: string, _options: RequestInit) => Response.json({
        data: {
          comments: [
            { comment_no: 1, content: '评论正文' },
          ],
        },
      }))
      await runInContext(script, fresh.context)
      expect(fresh.callHandler.mock.calls.some(([name]) => name === 'http')).toBe(false)
      const sheet = fresh.callHandler.mock.calls.find(([name]) => name === 'startBrowserDpwithHtml')!
      expect(sheet).toEqual([
        'startBrowserDpwithHtml',
        recommended,
        expect.stringContaining(name),
        label,
      ])
      const panel = new Window({ url: recommended })
      pages.push(panel)
      const html = String(sheet[2])
      Object.assign(panel, {
        flutter_inappwebview: { callHandler: fresh.callHandler },
        fetch: fetchComments,
      })
      panel.document.body.innerHTML = html.split('<body>')[1].split('<script')[0]
      runInNewContext(html.split('<script type="text/javascript">')[1].split('</script>')[0], {
        document: panel.document,
        setTimeout,
        clearTimeout,
        window: panel,
        location: panel.location,
        TextDecoder,
        Headers,
        btoa,
        URL,
        URLSearchParams,
      })
      await vi.waitFor(() => expect(panel.document.querySelector('article p')?.textContent).toBe('评论正文'))
      expect(panel.document.querySelector('nav button')).toBeNull()
      expect(fresh.callHandler.mock.calls.some(([name]) => name === 'http')).toBe(false)
      expect(fetchComments).toHaveBeenCalledTimes(1)
      const [address, init] = fetchComments.mock.calls[0]
      expect(init).toMatchObject({ mode: 'same-origin', credentials: 'same-origin', method: 'GET' })
      const { searchParams, origin } = new URL(address)
      expect(origin).toBe(recommended)
      expect(searchParams.get('target_type')).toBe(kind)
      expect(searchParams.get('target_id')).toBe(id)
    }

    expect(await page.scope.content(`${site}/read/24248122`)).toBe('')
    expect(page.callHandler).toHaveBeenCalledWith('log', expect.stringContaining('chapter.number'))
  })

  it.each([
    {
      id: 'alicesw',
      titles: ['找书', '作品榜', '作者榜'],
      tabs: ['browse', 'books', 'authors'],
      width: undefined,
    },
    {
      id: 'yaoluku',
      titles: ['精选', '找书'],
      tabs: ['featured', 'browse'],
      width: 1,
    },
    {
      id: 'fqsk',
      titles: ['找书', '作品榜'],
      tabs: ['browse', 'books'],
      width: 1,
    },
    {
      id: 'po18x',
      titles: ['找书'],
      tabs: [],
      width: undefined,
    },
    {
      id: 'pixiv',
      titles: ['小说', '漫画', '插画'],
      tabs: ['novel', 'manga', 'illust'],
      width: undefined,
    },
  ])('$id 发现入口直开完整页面，菜单只携带对应标签', async ({ id, titles, tabs, width }) => {
    const page = loadPage(id)
    const menu = JSON.parse(await page.scope.getfinds())
    const entries = id === 'pixiv'
      ? menu
      : menu.filter((item: { type: number }) => item.type === 1)
    expect(entries.map((item: { title: string }) => item.title)).toEqual(titles)
    for (const [index, entry] of entries.entries()) {
      expect(entry.type).toBe(1)
      expect(entry.width).toBe(width)
      expect(entry.action).toBeUndefined()
      expect(entry.url.startsWith('data:text/html;base64,')).toBe(true)
      const html = Buffer.from(entry.url.split(',')[1], 'base64').toString('utf8')
      const doc = page.scope.document.implementation.createHTMLDocument('')
      doc.documentElement.innerHTML = html
      const root = doc.getElementById('qysg-page')
      expect(doc.title).toBe(entry.title)
      expect(root.dataset.page).toBe(tabs.length ? 'discover' : 'browse')
      expect(JSON.parse(root.dataset.input)).toEqual(tabs.length
        ? { tab: tabs[index] }
        : null)
      expect(doc.querySelector('script')?.textContent).toBeTruthy()
    }
    expect(page.callHandler.mock.calls.some(([name]) => name === 'startBrowser' || name === 'http')).toBe(false)
  })

  it('原生切线后刷新失败只提示手动刷新，恢复默认后显示推荐线路', async () => {
    const page = loadPage('alicesw', undefined, false, { 访问线路: '02 海外永久地址' })
    const menu = JSON.parse(await page.scope.getfinds())
    const handler = page.callHandler.getMockImplementation()!
    page.callHandler.mockImplementation(async (name, ...args) => {
      if (name === 'refreshExplore')
        throw new Error('refresh')
      return handler(name, ...args)
    })
    await runInContext(menu.find((item: { title: string }) => item.title === '访问线路').action, page.context)
    expect(page.callHandler.mock.calls.filter(([name]) => name === 'showToast')).toEqual([
      ['showToast', '当前线路为02 海外永久地址，请手动刷新发现页'],
    ])
    page.callHandler.mockImplementation(handler)
    await runInContext(menu.find((item: { title: string }) => item.title === '恢复默认').action, page.context)
    expect(page.callHandler).toHaveBeenLastCalledWith('showToast', '当前线路为01 大陆推荐地址，请点右上角刷新列表')
  })

  it('并发取票的发起者和首个等待者超时后，仍在等待的章节合并补取一次', async () => {
    const page = loadPage('alicesw')
    const first = Promise.withResolvers<ReturnType<typeof response>>()
    const deadlines: (() => void)[] = []
    page.scope.setTimeout = (callback: () => void) => deadlines.push(callback)
    page.scope.clearTimeout = () => {}
    let tickets = 0
    page.callHandler.mockImplementation(async (handler, method) => {
      if (handler !== 'http')
        return null
      if (method === 'post' && ++tickets === 1)
        return first.promise
      return method === 'post'
        ? response('{"data":{"token":"replacement"}}')
        : response('{"data":{"can_read":true,"content":"正文"}}')
    })
    const read = (id: number) => page.scope.content(`https://www.alicesw.com/read/${id}`)
    const owner = read(1)
    await vi.waitFor(() => expect(tickets).toBe(1))
    const expired = read(2)
    const others = [
      read(3),
      read(4),
    ]
    await new Promise(resolve => setImmediate(resolve))
    deadlines[0]()
    deadlines[1]()
    expect(await owner).toBe('')
    expect(await expired).toBe('')
    await vi.waitFor(() => expect(tickets).toBe(2))
    first.resolve(response('{"data":{"token":"late"}}'))
    for (const chapter of await Promise.all(others))
      expect(chapter).toMatch(/^正文\r\n<img /)
    expect(tickets).toBe(2)
  })

  it('重新登录使在途票据失效，迟到结果不会覆盖新登录的票据', async () => {
    const page = loadPage('alicesw')
    const first = Promise.withResolvers<ReturnType<typeof response>>()
    let tickets = 0
    const used: string[] = []
    page.callHandler.mockImplementation(async (handler, ...args) => {
      if (handler !== 'http')
        return null
      if (args[0] === 'post') {
        if (++tickets === 1)
          return first.promise
        return response('{"data":{"token":"new"}}')
      }
      used.push(JSON.parse(String(args[3]))['x-reader-token'])
      return response('{"data":{"can_read":true,"content":"正文"}}')
    })
    const read = (id: number) => page.scope.content(`https://www.alicesw.com/read/${id}`)
    const old = read(1)
    await vi.waitFor(() => expect(tickets).toBe(1))
    await page.scope.getloginurl()
    expect(await read(2)).toContain('正文')
    first.resolve(response('{"data":{"token":"late"}}'))
    expect(await old).toBe('')
    expect(await read(3)).toContain('正文')
    expect(used).toEqual(['new', 'new'])
    expect(tickets).toBe(2)
  })

  it('登录检查与预读共享身份和票据，重复拒绝的令牌短期回退游客，缺屏宽仍可打开章评', async () => {
    const page = loadPage('alicesw')
    const identity = Promise.withResolvers<string>()
    let loads = 0
    let tickets = 0
    let reject = false
    const auth: boolean[] = []
    page.callHandler.mockImplementation(async (handler, ...args) => {
      if (handler === 'webview') {
        loads++
        return identity.promise
      }
      if (handler !== 'http')
        return null
      if (args[0] === 'post') {
        tickets++
        return response('{"data":{"token":"ticket"}}')
      }
      if (String(args[1]).includes('/users/me'))
        return response('{"data":{"id":1}}')
      const signed = !!JSON.parse(String(args[3])).authorization
      auth.push(signed)
      return signed && reject
        ? response('{}', 401)
        : response('{"data":{"can_read":true,"content":"正文"}}')
    })
    const read = (id: number) => page.scope.content(`https://www.alicesw.com/read/${id}`)
    const first = read(1)
    await vi.waitFor(() => expect(loads).toBe(1))
    const login = page.scope.login()
    identity.resolve(JSON.stringify({ token: 'test', expiresAt: Date.now() + 120000 }))
    expect(await login).toBe(true)
    expect(await first).toContain('qysgAction')
    expect(loads).toBe(1)
    reject = true
    expect(await read(2)).toContain('qysgAction')
    expect(await read(3)).toContain('qysgAction')
    expect(auth).toEqual([true, true, false, false])
    expect(loads).toBe(2)
    expect(tickets).toBe(1)
    await page.scope.getloginurl()
    reject = false
    expect(await read(4)).toContain('qysgAction')
    expect(auth.at(-1)).toBe(true)
    expect(loads).toBe(3)
    expect(tickets).toBe(2)
  })

  it('同源身份只读一次，目录并发 401 合并恢复，匿名搜索不带凭据', async () => {
    const page = loadPage('alicesw')
    const origin = recommended
    let token = 'old'
    let loads = 0
    const headers: string[] = []
    page.callHandler.mockImplementation(async (handler, ...args) => {
      if (handler === 'webview') {
        loads++
        expect(args[0]).toBe(`${origin}/`)
        const script = String(args[1])
        expect(runInNewContext(script, {
          location: new URL('https://other.example'),
        })).toBe('')
        return runInNewContext(script, {
          location: { origin },
          localStorage: {
            getItem: () => token,
          },
        })
      }
      if (handler !== 'http')
        return null
      const path = new URL(String(args[1])).pathname
      const { authorization } = JSON.parse(String(args[3]))
      if (path.endsWith('/search/books')) {
        expect(authorization).toBeUndefined()
        return response('{"data":{"items":[]}}')
      }
      expect(args[4]).toBe(false)
      headers.push(authorization)
      if (authorization
        ? authorization !== `Bearer ${token}`
        : path.endsWith('/users/me')) {
        return response('{}', 401)
      }
      if (path.endsWith('/users/me'))
        return response('{"data":{"id":7}}')
      return response(JSON.stringify({
        data: [
          {
            chapter_no: 22,
            title: '已购',
            is_free: false,
            is_unlocked: true,
          },
          {
            chapter_no: 23,
            title: '免费',
            is_free: true,
            is_unlocked: false,
          },
        ],
      }))
    })
    expect(await page.scope.getloginurl()).toBe(`${recommended}/login?redirect=%2F`)
    expect(await page.scope.login()).toBe(true)
    token = 'new'
    const chapters = (id: number) => page.scope.chapter(`https://www.alicesw.com/api/v1/books/${id}/chapters`)
    for (const value of await Promise.all([
      chapters(17),
      chapters(18),
    ])) {
      const [paid, free] = JSON.parse(value)
      expect(paid.isPay).toBe(true)
      expect(free.isPay).toBe(false)
    }
    expect(loads).toBe(2)
    expect(headers).toContain('Bearer old')
    expect(headers.filter(value => value === 'Bearer new')).toHaveLength(2)
    expect(await page.scope.search('明月', 1)).toBe('[]')
    token = ''
    expect(await page.scope.login()).toBe(false)
    expect(headers.at(-1)).toBe('Bearer new')
    expect(loads).toBe(3)
    expect(JSON.parse(await chapters(19))).toHaveLength(2)
    expect(headers.at(-1)).toBeUndefined()
    expect(loads).toBe(3)
    expect(page.callHandler.mock.calls.some(([name]) => name === 'log')).toBe(false)
  })

  it.each(['sort/1_1/', 'top/dayvisit_1/'])('po18x %s 实际 HTML 区分无效发现页与有效空列表', async (path) => {
    const url = `https://wap.po18x.vip/${path}`
    const invalid = loadPage('legacy-po18x', () => response('<h1>请完成验证</h1><p>访问受限</p>'))
    expect(await invalid.scope.find(url, 1)).toBe('[]')
    const log = invalid.callHandler.mock.calls.find(([name]) => name === 'log')
    expect(log).toBeDefined()
    expect(JSON.parse(log![1] as string)).toMatchObject({
      code: 'parse',
      sourceId: 'po18x',
      operation: 'find',
      requestId: 1,
      field: 'find.list',
    })
    const empty = loadPage('legacy-po18x', () => response('<div class="branch_menu"><h3>小说列表</h3><p>没有相关书籍</p></div>'))
    expect(await empty.scope.find(url, 1)).toBe('[]')
    expect(empty.callHandler.mock.calls.some(([name]) => name === 'log')).toBe(false)
  })

  it('显式小写头优先，POST Content-Type 的头和原生参数一致', async () => {
    const page = loadPage('alicesw')
    vi.stubGlobal('window', page.scope)
    await new Http().post('https://example.com/path', {
      headers: { 'referer': 'https://explicit.example/', 'content-type': 'text/plain' },
      body: 'test',
    })
    const call = page.callHandler.mock.calls.find(([name]) => name === 'http')!
    const headers = JSON.parse(call[4] as string)
    expect(Object.keys(headers).filter(key => key.toLowerCase() === 'referer')).toHaveLength(1)
    expect(Object.entries(headers).find(([key]) => key.toLowerCase() === 'referer')?.[1]).toBe('https://explicit.example/')
    expect(call[6]).toBe('text/plain')
  })

  it.each(['http2', 'https2'])('%s 原样传给原生，不制造 null 来源头', async (protocol) => {
    const page = loadPage('alicesw')
    vi.stubGlobal('window', page.scope)
    await new Http().get(`${protocol}://example.com/path`)
    const call = page.callHandler.mock.calls.find(([name]) => name === 'http')!
    expect(call[2]).toBe(`${protocol}://example.com/path`)
    const headers = JSON.parse(call[4] as string)
    expect(Object.keys(headers).map(key => key.toLowerCase())).not.toContain('origin')
    expect(Object.keys(headers).map(key => key.toLowerCase())).not.toContain('referer')
  })

  it.each(['application/json', ''])('显式 contentType=%s 与原生头保持一致', async (contentType) => {
    const page = loadPage('alicesw')
    vi.stubGlobal('window', page.scope)
    await new Http().post('https://example.com/path', {
      headers: { 'Content-Type': 'text/plain' },
      contentType,
      body: '{}',
      followRedirects: false,
    })
    const call = page.callHandler.mock.calls.find(([name]) => name === 'http')!
    expect(call.slice(0, 4)).toEqual([
      'http',
      'post',
      'https://example.com/path',
      '{}',
    ])
    expect(JSON.parse(call[4] as string)['content-type']).toBe(contentType)
    expect(call[5]).toBe(false)
    expect(call[6]).toBe(contentType)
  })

  it('fqsk 将 HTTP 失败映射为旧兜底，并保留安全的错误类别', async () => {
    const page = loadPage('fqsk', () => response('<h1>Service unavailable</h1>', 503))
    expect(await page.scope.info('https://aabook.xyz/book-6580.html')).toBe('{}')
    const log = page.callHandler.mock.calls.find(([name]) => name === 'log')!
    expect(log).toBeDefined()
    expect(JSON.parse(log[1] as string)).toMatchObject({
      sourceId: 'fqsk',
      operation: 'info',
      code: 'http',
      statusCode: 503,
    })
  })

  it.each(['null', 'reject'])('%s 原生失败经过实际 HTML 保持旧兜底和诊断', async (kind) => {
    const page = loadPage('fqsk', () => {
      if (kind === 'reject')
        throw new Error('private native message')
      return null
    })
    expect(await page.scope.info('https://aabook.xyz/book-6580.html')).toBe('{}')
    const log = page.callHandler.mock.calls.find(([name]) => name === 'log')!
    expect(log).toBeDefined()
    expect(JSON.parse(log[1] as string)).toMatchObject({
      code: kind === 'null'
        ? 'response'
        : 'transport',
      sourceId: 'fqsk',
      operation: 'info',
    })
    expect(log[1]).not.toContain('private native message')
  })

  it.each([
    [
      'search',
      ['我的', 1],
      { name: '我的支书生涯', author: 'ageliu', bookUrl: 'https://aabook.xyz/book-15.html' },
    ],
    [
      'info',
      ['https://aabook.xyz/book-6580.html'],
      { name: '时间可以停止', author: '兰陵小生', tocUrl: 'https://aabook.xyz/chapterList-6580.html' },
    ],
    [
      'chapter',
      ['https://aabook.xyz/chapterList-6580.html'],
      { name: '第1章 得到时空锁', chapterId: 'https://aabook.xyz/read-462749.html', index: 0 },
    ],
    [
      'find',
      ['https://aabook.xyz/category.html?pageNum={{page}}', 1],
      { bookUrl: 'https://aabook.xyz/book-1.html' },
    ],
  ] as const)('fqsk %s 已有样本经正式 HTML 返回字符串及关键字段', async (operation, args, expected) => {
    const fixture = readFileSync(new URL(`../fixtures/fqsk/${operation}.html`, import.meta.url), 'utf8')
    const page = loadPage('fqsk', () => response(fixture))
    const result = await page.scope[operation](...args)
    expect(typeof result).toBe('string')
    const parsed = JSON.parse(result)
    expect(operation === 'info'
      ? parsed
      : parsed[0]).toMatchObject(expected)
    expect(page.scope.createRuntime).toBeUndefined()
    expect(page.scope.http).toBeUndefined()
  })

  it.each([
    ...['fqsk', 'yaoluku', 'po18x', 'alicesw'].flatMap(id => recordedCases(id)),
    ...recordedCases('po18x', 'legacy'),
  ])('$scenario.sourceId/$name：真实场景经正式 HTML 核对独立事实', async (input) => {
    const { scenario } = input
    const replay = replayTransport(scenario)
    const page = loadPage(input.subdirectory ? 'legacy-po18x' : scenario.sourceId, (...args: any[]) => replay.request(args[0], args[1], {
      body: args[2],
      headers: JSON.parse(args[3]),
      followRedirects: args[4],
    }), false, scenario.initialCache, replay.load)
    const text = await page.scope[scenario.operation](...scenario.args)
    replay.finish()
    expect(typeof text).toBe('string')
    assertRecordedResult(input, scenario.operation === 'content'
      ? text
      : JSON.parse(text))
    expect(page.callHandler.mock.calls.some(([name]) => name === 'log')).toBe(false)
  })

  it('fqsk 能区分正常空搜索和缺少页面结构', async () => {
    const empty = loadPage('fqsk', () => response('<div class="sousuojieguo"><ul></ul></div>'))
    expect(await empty.scope.search('空结果', 1)).toBe('[]')
    expect(empty.callHandler.mock.calls.filter(([name]) => name === 'log')).toEqual([])

    const invalid = loadPage('fqsk', () => response('<h1>请完成验证</h1>'))
    expect(await invalid.scope.search('空结果', 1)).toBe('[]')
    const log = invalid.callHandler.mock.calls.find(([name]) => name === 'log')!
    expect(log).toBeDefined()
    expect(JSON.parse(log[1] as string)).toMatchObject({ sourceId: 'fqsk', operation: 'search', code: 'parse' })
  })

  it.each([
    ['动态占位', true, '<div id="chapter_content">内容读取中</div>'],
    ['动态验证', true, '<h1>请完成验证</h1><p>访问受限</p>'],
    ['静态验证', false, '<h1>请完成验证</h1><div id="chapter_content">访问受限</div>'],
  ] as const)('合成%s经正式 HTML 返回空正文并报告解析失败', async (_, dynamic, body) => {
    const entry = readFileSync(new URL('../fixtures/fqsk/content.html', import.meta.url), 'utf8')
    let requests = 0
    const page = loadPage('fqsk', () => response(++requests === 1 && dynamic
      ? entry
      : body))
    expect(await page.scope.content('https://aabook.xyz/read-462749.html')).toBe('')
    expect(requests).toBe(dynamic ? 2 : 1)
    const log = page.callHandler.mock.calls.find(([name]) => name === 'log')!
    expect(log).toBeDefined()
    expect(JSON.parse(log[1] as string)).toMatchObject({
      code: 'parse',
      sourceId: 'fqsk',
      operation: 'content',
      field: 'content.text',
    })
  })

  it('fqsk 备用线路读取旧书架，简介中的作者、分类和推荐动作可在新实例打开', async () => {
    const page = loadPage('fqsk', (_method, url) => {
      const file = String(url).includes('chapterList')
        ? 'chapter'
        : 'info'
      return response(readFileSync(new URL(`../fixtures/fqsk/${file}.html`, import.meta.url), 'utf8'))
    }, false, { 访问线路: '02 备用线路' })
    const book = JSON.parse(await page.scope.info('https://aabook.xyz/book-6580.html'))
    expect(book).toMatchObject({
      bookUrl: 'https://aabook.xyz/book-6580.html',
      tocUrl: 'https://aabook.xyz/chapterList-6580.html',
      coverUrl: 'https://fqbook.cc/img-6580.jpg',
    })
    const chapters = JSON.parse(await page.scope.chapter(book.tocUrl))
    expect(chapters[0].chapterId).toBe('https://aabook.xyz/read-462749.html')
    expect(page.callHandler.mock.calls.filter(([name]) => name === 'http').map(call => call[2])).toEqual([
      'https://fqbook.cc/book-6580.html',
      'https://fqbook.cc/chapterList-6580.html',
    ])
    const fresh = loadPage('fqsk')
    const inputs = []
    for (const [, script] of book.intro.matchAll(/@onclick:([^<]+)<\/button>/g)) {
      await runInContext(script, fresh.context)
      const call = fresh.callHandler.mock.calls.findLast(([name]) => name === 'startBrowser')!
      const html = Buffer.from(String(call[1]).split(',')[1], 'base64').toString('utf8')
      const doc = fresh.scope.document.implementation.createHTMLDocument('')
      doc.documentElement.innerHTML = html
      const root = doc.getElementById('qysg-page')
      inputs.push([
        root.dataset.page,
        JSON.parse(root.dataset.input),
      ])
    }
    expect(inputs).toEqual([
      [
        'related',
        { kind: 'author', id: '6580' },
      ],
      [
        'discover',
        { category: 'yineng' },
      ],
      [
        'related',
        { kind: 'recommendations', id: '6580' },
      ],
    ])
    expect(fresh.callHandler.mock.calls.some(([name]) => name === 'http')).toBe(false)
  })

  it('fqsk 全屏列表未关闭时拒绝嵌套和设置提交，返回后仅响应新的点击', async () => {
    const page = loadPage('fqsk')
    const opened = Promise.withResolvers<void>()
    const closed = Promise.withResolvers<string>()
    const handler = page.callHandler.getMockImplementation()!
    page.callHandler.mockImplementation(async (name, ...args) => {
      if (name === 'startBrowser') {
        opened.resolve()
        return closed.promise
      }
      return handler(name, ...args)
    })
    const click = (name: string, id = '') => runInContext(action(name, id), page.context)
    const first = click('author', '6580')
    await opened.promise
    await click('author', '5215')
    await click('category', 'yineng')
    await click('recommendations', '5215')
    await click('editRoute')
    const calls = (key: string) => page.callHandler.mock.calls.filter(([name]) => name === key)
    expect(calls('showToast')).toHaveLength(4)
    for (const [, message] of calls('showToast'))
      expect(message).toBe('请先关闭上一层页面，稍后再试')
    expect(calls('log')).toHaveLength(4)
    for (const [, log] of calls('log'))
      expect(JSON.parse(String(log))).toMatchObject({ code: 'operation', field: 'browser.busy' })
    expect(calls('base64encode')).toHaveLength(1)
    expect(calls('cache.set')).toHaveLength(0)
    closed.resolve('null')
    await first
    expect(calls('startBrowser').map(call => call[2])).toEqual(['作者作品'])
    await click('recommendations', '5215')
    expect(calls('startBrowser').map(call => call[2])).toEqual(['作者作品', '相关推荐'])
  })

  it('fqsk 切线及恢复默认时提示重新打开独立页面', async () => {
    const page = loadPage('fqsk', undefined, false, { 访问线路: '02 备用线路' })
    const menu = JSON.parse(await page.scope.getfinds())
    await runInContext(menu.find((item: { title: string }) => item.title === '访问线路').action, page.context)
    expect(page.callHandler).toHaveBeenLastCalledWith('showToast', '当前线路为02 备用线路，请重新打开找书或作品榜')
    await runInContext(menu.find((item: { title: string }) => item.title === '恢复默认').action, page.context)
    expect(page.callHandler).toHaveBeenLastCalledWith('showToast', '当前线路为01 默认线路，请重新打开找书或作品榜')
  })

  it.each([
    [{}, 'https://aabook.xyz'],
    [
      { 访问线路: '自定义', 自定义地址: 'https://mirror.example/' },
      'https://mirror.example',
    ],
  ] as const)('合成动态正文在同一线路完成两次请求和 Referer 序列化 %s', async (cache, origin) => {
    const requested: unknown[][] = []
    const page = loadPage('fqsk', (...args) => {
      requested.push(args)
      return requested.length === 1
        ? response('<script>ajaxGetContent("321"); var u="_getcontent.php?id="+chapid+"&v=synthetic-token";</script><div id="chapter_content">内容读取中</div>')
        : response('<p>aabook_readfile</p><p>合成第一段。</p><p>合成第二段。</p>')
    }, false, cache)
    const url = 'https://aabook.xyz/read-321.html'
    expect(await page.scope.content(url)).toBe('合成第一段。\r\n\r\n合成第二段。')
    expect(requested).toHaveLength(2)
    expect(requested[0][1]).toBe(`${origin}/read-321.html`)
    expect(requested[1][1]).toBe(`${origin}/_getcontent.php?id=321&v=synthetic-token`)
    expect(JSON.parse(requested[1][3] as string).referer).toBe(requested[0][1])
  })
})
