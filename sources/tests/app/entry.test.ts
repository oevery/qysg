// @vitest-environment node

import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createContext, runInContext, runInNewContext } from 'node:vm'
import { defineSource, percentEncodeGBK } from '@oevery/qysg-source-kit'
import { Window } from 'happy-dom'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Http } from '../../../source-kit/src/app/bridge'
import { replayTransport } from '../../../source-kit/src/node/run'
import { runNode } from '../../../source-kit/tests/node/process'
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
  ], root, 20000)
  expect(result.status, `${result.stdout}${result.stderr}`).toBe(0)
}, 25000)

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
  const availableAtReady: boolean[] = []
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
      availableAtReady.push([
        'search',
        'info',
        'chapter',
        'content',
        'getfinds',
        'find',
        'gethelp',
        'callbackjs',
      ]
        .every(key => typeof scope[key] === 'function'))
    }
    return name === 'http'
      ? request(...args)
      : null
  })
  if (!delayed)
    scope.flutter_inappwebview = { callHandler }

  const html = readFileSync(join(outputDir, 'html', `${id}.html`), 'utf8')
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

describe('正式 HTML 与真实桥接的运行时边界', () => {
  it('正式构建在临时目录输出完整索引，默认 dist 内容和修改状态保持不变', () => {
    expect(distFingerprint()).toBe(distBefore)
    const ids = ['69xku', 'alicesw', 'fqsk', 'po18x']
    expect(readdirSync(join(outputDir, 'html')).sort()).toEqual(ids.map(id => `${id}.html`))
    expect(readdirSync(join(outputDir, 'json')).sort()).toEqual([
      '69xku.json',
      'alicesw.json',
      'all.json',
      'fqsk.json',
      'po18x.json',
    ])
    const all = JSON.parse(readFileSync(join(outputDir, 'json', 'all.json'), 'utf8'))
    expect(all).toHaveLength(4)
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

  it.each(['fqsk', 'alicesw', '69xku', 'po18x'])('%s 在完整入口安装后才通知原生', async (id) => {
    const page = loadPage(id)
    expect(page.availableAtReady).toEqual([true])
    expect(page.scope.gethelp()).toContain('作者:')
    expect(await page.scope.callbackjs('saveRead', '{}')).toBe(false)
  })

  it('延迟平台事件只通知一次，通知时函数已经可用', () => {
    const page = loadPage('fqsk', undefined, true)
    expect(page.availableAtReady).toEqual([])
    page.ready()
    page.ready()
    expect(page.availableAtReady).toEqual([true])
  })

  it.each([
    ['alicesw', 'https://www.alicesw.com/api/v1/books/47802', '明月传'],
    ['69xku', 'https://www.69xku.com/book/3571/', '我有墙头千千万'],
    ['po18x', 'https://wap.po18x.vip/book/123027/', '赌 （校园，1V1）'],
  ])('%s 迁移后详情通过实际 HTML，失败保持 App 兜底及诊断', async (id, url, name) => {
    const fixture = readFileSync(new URL(`../fixtures/${id}/${id === 'alicesw'
      ? 'info-live-response-2.json'
      : 'info.html'}`, import.meta.url), 'utf8')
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
    ['69xku', 'https://www.69xku.com/search/', 'searchkey=A%26B%2BC%23D&action=login&submit='],
    ['po18x', 'https://wap.po18x.vip/s.php', 's=A%26B%2BC%23D&type=articlename'],
  ])('%s 实际 HTML 的特殊关键词请求没有截断', async (id, url, body) => {
    const fixture = readFileSync(new URL(`../fixtures/${id}/${id === 'alicesw'
      ? 'search-live-response-1.json'
      : 'search.html'}`, import.meta.url), 'utf8')
    const page = loadPage(id, () => response(fixture))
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
    const page = loadPage('po18x', () => response('<div class="searchresult"></div>'))
    await page.scope.search('我的 A+B&%', 1)
    const call = page.callHandler.mock.calls.find(([name]) => name === 'http')
    expect(call?.[3]).toBe('s=%CE%D2%B5%C4%20A%2BB%26%25&type=articlename')
  })

  it('po18x 实际 HTML 拒绝不可表示字符与循环目录，不返回部分成功', async () => {
    const encoding = loadPage('po18x')
    expect(await encoding.scope.search('A🙂B', 1)).toBe('[]')
    const log = encoding.callHandler.mock.calls.find(([name]) => name === 'log')!
    expect(JSON.parse(log[1] as string).code).toBe('encoding')
    expect(encoding.callHandler.mock.calls.some(([name]) => name === 'http')).toBe(false)
    let requests = 0
    const cycle = loadPage('po18x', () => {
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
      const page = loadPage('po18x', (_method, url) => {
        urls.push(url)
        return response(urls.length === 1
          ? chapter + pagination
          : '<ul class="chapters"><li><a href="/read/2">第二章</a></li></ul>')
      })
      runInContext('delete Array.prototype.at', page.context)
      const chapters = JSON.parse(await page.scope.chapter('https://wap.po18x.vip/catalog/a'))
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
    const document = page.scope.document
    page.callHandler.mockImplementation(async (handler, url, script) => {
      if (handler === 'getWidth')
        return 820
      if (handler === 'webview') {
        return runInNewContext(String(script), {
          location: new URL(String(url)),
          document,
        })
      }
      return null
    })
    document.body.innerHTML = `<section data-chapter-id="1"><article data-reader-part="text">上一章</article></section>
      <section data-chapter-id="52384192"><h2>第二章</h2><article data-reader-part="text"><p>目\u200B标</p><p>下段</p></article>
      <aside>作者的话</aside><button aria-label="评论，2 条"></button></section>`
    const url = `${site}/read/52384192`
    const content = await page.scope.content(url, `${site}/books/766346?private=1`)
    const [, svg, options] = content.match(/^目标\r\n\r\n下段\r\n<img src="data:image\/svg\+xml;base64,([^,]+),(\{.*\})" \/>$/)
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
      await runInContext(script, fresh.context)
      expect(fresh.callHandler.mock.calls.some(([name]) => name === 'http')).toBe(false)
      const sheet = fresh.callHandler.mock.calls.find(([name]) => name === 'startBrowserDpwithHtml')!
      expect(sheet).toEqual([
        'startBrowserDpwithHtml',
        recommended,
        expect.stringContaining(name),
        label,
      ])
      const panel = new Window({ url: site })
      pages.push(panel)
      const html = String(sheet[2])
      panel.document.body.innerHTML = html.split('<body>')[1].split('<script')[0]
      const fetch = vi.fn(async (_url: URL) => Response.json({
        data: {
          comments: [
            { comment_no: 1, content: '评论正文' },
          ],
        },
      }))
      runInNewContext(html.split('<script type="text/javascript">')[1].split('</script>')[0], {
        document: panel.document,
        window: panel,
        location: panel.location,
        URL,
        fetch,
      })
      await vi.waitFor(() => expect(panel.document.querySelector('article p')?.textContent).toBe('评论正文'))
      expect(panel.document.querySelector('nav button')).toBeNull()
      expect(fetch).toHaveBeenCalledTimes(1)
      const { searchParams } = fetch.mock.calls[0][0]
      expect(searchParams.get('target_type')).toBe(kind)
      expect(searchParams.get('target_id')).toBe(id)
    }

    expect(await page.scope.content(`${site}/read/24248122`)).toBe('')
    expect(page.callHandler).toHaveBeenCalledWith('log', expect.stringContaining('content.article'))
    expect(page.callHandler).toHaveBeenCalledWith('showToast', '未获取到正文，请刷新重试，或检查当前线路和登录状态')
    document.body.innerHTML = '<section><div><header><h2 data-zh-skip>第一章</h2></header><article>首屏正文</article></div></section>'
    expect(await page.scope.content(`${site}/read/24248122`)).toBe('首屏正文')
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

  it('alicesw 身份、目录和正文携带同源令牌，正文附加阅读票据头且过期后可匿名阅读免费章', async () => {
    const origin = recommended
    const events: { channel: string, method: string, path: string, headers: Record<string, string> }[] = []
    let token = 'test-session'
    const page = loadPage('alicesw')
    page.callHandler.mockImplementation(async (handler, ...args) => {
      if (handler === 'http') {
        const method = String(args[0])
        const path = new URL(String(args[1])).pathname
        const headers = JSON.parse(String(args[3])) as Record<string, string>
        events.push({
          channel: 'http',
          method,
          path,
          headers,
        })
        if (path === '/api/v1/reader/ticket') {
          expect(method).toBe('post')
          expect(headers['x-reader-client']).toBe('web-reader-1')
          return response(JSON.stringify({
            code: 200,
            data: { token: 'test-ticket', expires_in: 1200 },
            token: 'test-ticket',
            expires_in: 1200,
          }))
        }
        if (path === '/api/v1/search/books') {
          return response(JSON.stringify({
            data: { items: [] },
          }))
        }
        if (path === '/api/v1/chapters/23') {
          expect(headers.authorization).toBeUndefined()
          expect(headers['x-reader-token']).toBe('test-ticket')
          expect(headers['x-reader-shield']).toBe('1')
          return response(JSON.stringify({
            data: { can_read: true, content: '免费正文' },
          }))
        }
        return response('{}', 404)
      }
      if (handler !== 'webview')
        return null
      if (String(args[0]).startsWith(`${origin}/read/`))
        return null
      expect(args[0]).toBe(`${origin}/robots.txt`)
      return runInNewContext(String(args[1]), {
        document: page.scope.document,
        location: { origin },
        localStorage: {
          getItem: (key: string) => key === 'access_token'
            ? token
            : null,
        },
        XMLHttpRequest: class {
          path = ''
          status = 200
          responseText = ''
          headers: Record<string, string> = {}
          open(method: string, url: string) {
            this.path = new URL(url).pathname
            expect(method).toBe('GET')
          }

          setRequestHeader(key: string, value: string) {
            this.headers[key.toLowerCase()] = value
          }

          send() {
            events.push({
              channel: 'webview',
              method: 'GET',
              path: this.path,
              headers: this.headers,
            })
            if (token === 'expired') {
              this.status = 401
              return
            }
            switch (this.path) {
              case '/api/v1/users/me':
                this.responseText = JSON.stringify({
                  data: { id: 7 },
                })
                break
              case '/api/v1/books/17/chapters':
                this.responseText = JSON.stringify({
                  data: [
                    {
                      chapter_no: 22,
                      title: '已解锁',
                      is_free: false,
                      is_unlocked: true,
                    },
                    {
                      chapter_no: 23,
                      title: '免费章',
                      is_free: true,
                      is_unlocked: false,
                    },
                  ],
                })
                break
              case '/api/v1/chapters/22':
                this.responseText = JSON.stringify({
                  data: { can_read: true, content: '已解锁正文' },
                })
                break
              default:
                this.status = 404
            }
          }
        },
      })
    })
    expect(await page.scope.getloginurl()).toBe(`${recommended}/login?redirect=%2F`)
    expect(await page.scope.login()).toBe(true)
    const [paid, free] = JSON.parse(await page.scope.chapter('https://www.alicesw.com/api/v1/books/17/chapters'))
    expect(paid.isPay).toBe(true)
    expect(await page.scope.content(paid.chapterId)).toBe('已解锁正文')
    await page.scope.search('明月', 1)
    token = 'expired'
    expect(await page.scope.content(free.chapterId)).toBe('免费正文')
    expect(await page.scope.login()).toBe(false)
    expect(events.map(({ channel, method, path }) => `${channel} ${method} ${path}`)).toEqual([
      'webview GET /api/v1/users/me',
      'webview GET /api/v1/books/17/chapters',
      'http post /api/v1/reader/ticket',
      'webview GET /api/v1/chapters/22',
      'http get /api/v1/search/books',
      'http post /api/v1/reader/ticket',
      'webview GET /api/v1/chapters/23',
      'http get /api/v1/chapters/23',
      'webview GET /api/v1/users/me',
    ])
    const chapter22 = events.find(event => event.path === '/api/v1/chapters/22')!
    expect(chapter22.headers).toMatchObject({ 'authorization': 'Bearer test-session', 'x-reader-token': 'test-ticket', 'x-reader-shield': '1' })
    const chapter23 = events.find(event => event.channel === 'webview' && event.path === '/api/v1/chapters/23')!
    expect(chapter23.headers).toMatchObject({ 'authorization': 'Bearer expired', 'x-reader-token': 'test-ticket', 'x-reader-shield': '1' })
    const search = events.find(event => event.path === '/api/v1/search/books')!
    expect(search.headers.authorization).toBeUndefined()
    const guest = loadPage('alicesw', () => response('{}', 401))
    expect(await guest.scope.login()).toBe(false)
    expect(guest.callHandler.mock.calls.some(([name]) => name === 'log')).toBe(false)
  })

  it.each(['sort/1_1/', 'top/dayvisit_1/'])('po18x %s 实际 HTML 区分无效发现页与有效空列表', async (path) => {
    const url = `https://wap.po18x.vip/${path}`
    const invalid = loadPage('po18x', () => response('<h1>请完成验证</h1><p>访问受限</p>'))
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
    const empty = loadPage('po18x', () => response('<div class="branch_menu"><h3>小说列表</h3><p>没有相关书籍</p></div>'))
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

  it.each(['fqsk', '69xku', 'po18x', 'alicesw'].flatMap(id => recordedCases(id)))('$scenario.sourceId/$name：真实场景经正式 HTML 核对独立事实', async (input) => {
    const { scenario } = input
    const replay = replayTransport(scenario)
    const page = loadPage(scenario.sourceId, (...args: any[]) => replay.request(args[0], args[1], {
      body: args[2],
      headers: JSON.parse(args[3]),
      followRedirects: args[4],
    }), false, scenario.initialCache)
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

  it('合成动态正文验证实际两次请求及序列化，不冒充真实后续响应', async () => {
    const requested: unknown[][] = []
    const page = loadPage('fqsk', (...args) => {
      requested.push(args)
      return requested.length === 1
        ? response('<script>ajaxGetContent("321"); var u="_getcontent.php?id="+chapid+"&v=synthetic-token";</script><div id="chapter_content">内容读取中</div>')
        : response('<p>aabook_readfile</p><p>合成第一段。</p><p>合成第二段。</p>')
    })
    const url = 'https://aabook.xyz/read-321.html'
    expect(await page.scope.content(url)).toBe('合成第一段。\r\n\r\n合成第二段。')
    expect(requested).toHaveLength(2)
    expect(requested[0][1]).toBe(url)
    expect(requested[1][1]).toBe('https://aabook.xyz/_getcontent.php?id=321&v=synthetic-token')
    expect(JSON.parse(requested[1][3] as string).referer).toBe(url)
  })
})
