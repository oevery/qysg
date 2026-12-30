// @vitest-environment node

import type { TransportResponse } from '@oevery/qysg-source-kit'
import type { Scenario } from '../../../source-kit/src/node/run'
import { Buffer } from 'node:buffer'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createBook, createChapter, decodeBase64, decodeBase64Utf8, defineSource, defineStore, encodeText, EncodingError, extractContent, find, percentEncodeGBK, readTextContent } from '@oevery/qysg-source-kit'
import { checkExpectation, createRuntime, replaySource, runSource } from '@oevery/qysg-source-kit/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { pageRenderer } from '../../../source-kit/src/app/document'
import { checkSource } from '../../../source-kit/src/node/check'
import { identifyRequest, runOperation, summarizeRun } from '../../../source-kit/src/node/run'
import { loadScenario, recordOperation } from '../../../source-kit/src/node/samples'
import alice from '../../src/alicesw'
import fqsk from '../../src/fqsk'
import po18x from '../../src/po18x'
import yaoluku from '../../src/yaoluku'
import po from '../fixtures/po18x/legacy/src/po18x'
import { recommended } from '../seeds/alicesw'
import { recordedCases } from '../sources/recorded'
import { exchange, fixture } from '../sources/scenarios'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function response(data: string, statusCode = 200): TransportResponse {
  return {
    data,
    statusCode,
    headers: {},
    body: '',
    method: 'get',
    statusMessage: '',
  }
}

describe('操作执行、匹配和诊断', () => {
  it('可选统计覆盖并行请求、惰性 DOM、提取与共享状态，默认报告保持原形', async () => {
    const url = 'https://example.com/read'
    const useStore = defineStore('secret-store', {
      state: () => ({ count: 0 }),
      persist: {
        pick: ['count'],
      },
    })
    const source = defineSource({
      id: 'profile',
      name: '诊断',
      url,
      operations: {
        async getContent(ctx) {
          const store = await useStore(ctx)
          const other = await useStore(ctx)
          const load = async () => {
            await store.$patch({ count: 1 })
            return ctx.parallel([url, url], address => ctx.requestPage(address))
          }
          const [[first]] = await Promise.all([
            store.$singleFlight('secret-job', load),
            other.$singleFlight('secret-job', load),
          ])
          const main = first.page.clone().raw!.querySelector('main')!
          const text = extractContent(main, { exclude: '.noise' })
          await store.$reset()
          return readTextContent({ require: ctx.require }, text)
        },
      },
    })
    const scenario: Scenario = {
      version: 1,
      sourceId: source.id,
      operation: 'content',
      args: [url],
      provenance: 'synthetic',
      exchanges: [
        exchange('get', url, '<main>保留<span class="noise">排除</span></main>'),
        exchange('get', url, '无需解析'),
      ],
    }
    const [regular, profiled] = await Promise.all([false, true].map(profile =>
      runOperation(source, 'content', [url], { scenario, profile })))
    expect(regular.data).toBe('保留')
    const bytes = scenario.exchanges.map(item => Buffer.byteLength(item.response.data))
    expect(profiled.requests.map(request => request.responseBytes)).toEqual(bytes)
    expect(profiled.profile?.http.responseBytes).toBe(bytes[0] + bytes[1])
    expect(profiled.requests.every(request => typeof request.ms === 'number')).toBe(true)
    expect(profiled.data).toEqual(regular.data)
    expect(summarizeRun(regular)).not.toHaveProperty('profile')
    expect(profiled.profile).toMatchObject({
      durationMs: expect.any(Number),
      http: {
        requests: 2,
        peak: 2,
        ms: expect.any(Number),
      },
      dom: {
        parses: 1,
        clones: 1,
        ms: expect.any(Number),
      },
      content: {
        html: 1,
        plain: 1,
        excluded: 1,
        visited: 2,
        ms: expect.any(Number),
      },
      store: { created: 1, hits: 1, joined: 1 },
      cache: { reads: 1, writes: 1, removals: 1 },
    })
    expect(JSON.stringify(summarizeRun(profiled))).not.toMatch(/secret|保留|排除|example\.com/)
  })

  it.each([alice, yaoluku, po, fqsk])('$id 本地录制边界与请求回放的详情语义一致', async (source) => {
    const file = new URL(`../fixtures/${source === po
      ? 'po18x/legacy'
      : source.id}/info.scenario.json`, import.meta.url)
    const scenario = loadScenario(fileURLToPath(file))
    expect(scenario.provenance).toBe('synthetic')
    expect(scenario.exchanges[0].capturedAt).toBeNull()
    let index = 0
    const recorded = await runOperation(source, 'info', scenario.args, {
      transport: {
        async request() {
          return scenario.exchanges[index++].response
        },
      },
    })
    const replayed = await runOperation(source, 'info', scenario.args, { scenario })
    expect(recorded.status).toBe('success')
    expect(replayed.status).toBe('success')
    expect(replayed.data).toEqual(recorded.data)
    expect(recorded.requests).toEqual(scenario.exchanges.map(({ request, response }, i) => ({ requestId: i + 1, method: request.method, statusCode: response.statusCode })))
  })

  it.each([
    [alice, `${recommended}/api/v1/search/books?q=A%26B%2BC%23D&sort=relevance&page=1&page_size=12&zh=hans`, undefined],
    [yaoluku, 'https://www.yaoluku.com/search/', 'searchkey=A%26B%2BC%23D&searchtype=all'],
    [po, 'https://wap.po18x.vip/s.php', 's=A%26B%2BC%23D&type=articlename'],
    [fqsk, 'https://aabook.xyz/search.html?searchword=A%26B%2BC%23D&page=1', undefined],
  ] as const)('$id 搜索保留特殊关键词的实际 URL/body', async (source, expectedUrl, expectedBody) => {
    const request = vi.fn(async () => response(source.id === 'alicesw'
      ? readFileSync(new URL('../fixtures/alicesw/search-live-response-1.json', import.meta.url), 'utf8')
      : fixture(source.id, source.id === 'yaoluku'
          ? 'search-live-response-1'
          : 'search')))
    const result = await runOperation(source, 'search', ['A&B+C#D', 1], {
      transport: { request },
    })
    expect(result.status).toBe('success')
    const [method, url, opts] = request.mock.calls[0] as unknown as [string, string, { body?: string }]
    expect(url).toBe(expectedUrl)
    expect(method).toBe(expectedBody ? 'post' : 'get')
    expect(opts.body).toBe(expectedBody)
  })

  it.each([
    ['method', 'method-mismatch'],
    ['url', 'address-mismatch'],
    ['body', 'fingerprint-mismatch'],
    ['missing', 'unexpected-request'],
    ['extra', 'unconsumed-request'],
    ['webview', 'transport-mismatch'],
  ] as const)('%s 不匹配必须失败且无网络回退', async (kind, reason) => {
    const scenario = loadScenario(fileURLToPath(new URL('../fixtures/yaoluku/search-live.scenario.json', import.meta.url)))
    if (kind === 'webview') {
      scenario.exchanges[0].request.method = 'webview'
    }
    else if (kind === 'missing') {
      scenario.exchanges = []
    }
    else if (kind === 'extra') {
      scenario.exchanges.push(structuredClone(scenario.exchanges[0]))
    }
    else {
      scenario.exchanges[0].request = identifyRequest(kind === 'method'
        ? 'get'
        : 'post', kind === 'url'
        ? 'https://www.yaoluku.com/wrong/'
        : 'https://www.yaoluku.com/search/', {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: kind === 'body'
          ? 'wrong'
          : `searchkey=${encodeURIComponent('我有墙头千千万')}&searchtype=all`,
      })
    }
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const result = await runOperation(yaoluku, 'search', scenario.args, { scenario })
    expect(result.status).toBe('failed')
    expect(result.diagnostic).toMatchObject({
      code: 'mismatch',
      sourceId: 'yaoluku',
      operation: 'search',
      requestId: expect.any(Number),
      reason,
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('书源捕获额外请求的异常后，回放仍报告首次不匹配', async () => {
    const url = 'https://example.com/read'
    const source = defineSource({
      id: 'optional',
      name: '可选请求',
      url,
      operations: {
        async getContent(ctx) {
          const { text } = await ctx.http(url)
          await ctx.http(`${url}/optional`).catch(() => null)
          return text
        },
      },
    })
    const scenario: Scenario = {
      version: 1,
      sourceId: source.id,
      operation: 'content',
      args: [url],
      provenance: 'synthetic',
      exchanges: [
        exchange('get', url, '正文'),
      ],
    }
    const result = await runOperation(source, 'content', scenario.args, { scenario })
    expect(result.status).toBe('failed')
    expect(result.diagnostic).toMatchObject({ code: 'mismatch', field: 'scenario.requests', requestId: 2 })
  })

  it('非回放运行显式共享 Cache，场景始终只读写自己的缓存', async () => {
    const useCount = defineStore('counter', {
      state: () => ({ visits: 0 }),
      persist: {
        pick: ['visits'],
      },
    })
    const source = defineSource({
      id: 'visits',
      name: '计数',
      url: 'https://example.org',
      operations: {
        async getContent(ctx) {
          const count = await useCount(ctx)
          await count.$patch(({ visits }) => ({ visits: visits + 1 }))
          return String(count.visits)
        },
      },
    })
    const values = new Map<string, string>()
    const cache = {
      get: async (key: string) => values.get(key) ?? null,
      set: async (key: string, value: string) => values.set(key, value),
    }
    const args = ['chapter']
    const scenario: Scenario = {
      version: 1,
      sourceId: source.id,
      operation: 'content',
      args,
      provenance: 'synthetic',
      exchanges: [],
    }
    expect((await runOperation(source, 'content', args)).diagnostic).toMatchObject({ code: 'unsupported', field: 'cache' })
    const first = await runOperation(source, 'content', args, { cache, profile: true })
    expect(first.data).toBe('1')
    expect(first.profile?.cache).toEqual({ reads: 1, writes: 1, removals: 0 })
    expect((await runOperation(source, 'content', args, { cache, scenario })).data).toBe('1')
    expect((await runOperation(source, 'content', args, { cache })).data).toBe('2')
  })

  it.each([
    [alice, 'passed', undefined],
    [yaoluku, 'passed', undefined],
    [po18x, 'incomplete', 'info.bookUrl'],
    [fqsk, 'incomplete', 'listing.input'],
  ] as const)('$0.id 串联同一本书的实录并定位缺口', async (source, status, field) => {
    const files = recordedCases(source.id).map(({ name }) =>
      fileURLToPath(new URL(`../fixtures/${source.id}/${name}.scenario.json`, import.meta.url)))
    const result = await checkSource(source, { files })
    expect(result.status).toBe(status)
    expect(result.diagnostic?.field).toBe(field)
    if (status === 'passed') {
      expect(result.runs.map(run => run.operation)).toEqual(['search', 'info', 'chapter', 'content'])
      expect(result.runs.at(-1)?.index).toBe(0)
      expect(result.runs.every(run => run.evidence?.expected === 'passed')).toBe(true)
    }
  })

  it('链路区分未绑定、无法执行和核对失败的预期，摘要隐藏预期原文', async () => {
    const root = fileURLToPath(new URL('../fixtures/yaoluku/', import.meta.url))
    const dir = mkdtempSync(join(tmpdir(), 'qysg-evidence-'))
    try {
      const files = ['search', 'info', 'chapter'].map(name => join(root, `${name}-live.scenario.json`))
      const content = join(dir, 'content-live.scenario.json')
      cpSync(join(root, 'content-live.scenario.json'), content)
      const response = 'content-live-response-1.html'
      cpSync(join(root, response), join(dir, response))
      files.push(content)
      const check = () => checkSource(yaoluku, { files })
      const missing = await check()
      expect(missing.status).toBe('passed')
      expect(missing.runs.at(-1)?.evidence?.expected).toBe('missing')

      const expected = JSON.parse(readFileSync(join(root, 'content-live.expected.json'), 'utf8'))
      const save = () => writeFileSync(join(dir, 'content-live.expected.json'), JSON.stringify(expected))
      expected.semanticSha256 = '0'.repeat(64)
      save()
      const wrong = await check()
      expect(wrong.status).toBe('failed')
      expect(wrong.runs.at(-1)?.evidence?.expected).toBe('failed')

      delete expected.responseSha256[response]
      save()
      const incomplete = await check()
      expect(incomplete.status).toBe('incomplete')
      expect(incomplete.runs.at(-1)?.evidence).toMatchObject({
        expected: 'unsupported',
        missing: ['expected.responses'],
      })
      expect(JSON.stringify(incomplete)).not.toContain('semanticSha256')
    }
    finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('公开断言直接核对作者的直开菜单、HTML 简介和带选项的封面', async () => {
    const menu = await runSource(yaoluku, 'getDiscoveryEntries', {}, {
      renderPage: pageRenderer('', ''),
    })
    checkExpectation(menu.data, {
      version: 1,
      sourceId: yaoluku.id,
      operation: 'getfinds',
      expected: {
        first: {
          type: 1,
          page: 'discover',
          input: { tab: 'featured' },
        },
      },
    })
    const book = createBook({
      name: '示例',
      bookUrl: 'book',
      intro: { html: '<b>简介</b>' },
      coverUrl: { url: 'cover', imageDecode: true },
    })
    const expected = { intro: '@html: <b>简介</b>', coverUrl: 'cover,{"imageDecode":true}' }
    checkExpectation(book, {
      version: 1,
      sourceId: 'demo',
      operation: 'info',
      expected,
    })
    checkExpectation([book], {
      version: 1,
      sourceId: 'demo',
      operation: 'search',
      expected: { first: expected },
    })
    expect(() => checkExpectation([book], {
      version: 1,
      sourceId: 'demo',
      operation: 'find',
      expected: {
        first: { coverUrl: 'cover' },
      },
    })).toThrow(expect.objectContaining({ field: 'evidence.find.first' }))
  })

  it('同一搜索的不同场景各自使用原始输入，关联后拒绝重复章节标识', async () => {
    const source = defineSource({
      id: 'flow',
      name: '链路',
      url: 'https://example.com',
      operations: {
        async search(_ctx, { env }) {
          return env
            ? [
                createBook({ name: '示例', bookUrl: 'book' }),
              ]
            : []
        },
        async getBook() {
          return createBook({ name: '示例', bookUrl: 'book', tocUrl: 'toc' })
        },
        async getChapters() {
          return [0, 1].map(index => createChapter({ name: '章节', chapterId: '重复' }, index))
        },
      },
    })
    const dir = mkdtempSync(join(tmpdir(), 'qysg-chain-'))
    try {
      const files = [
        [
          'search',
          ['书', 1],
        ],
        [
          'search',
          ['书', 1, 'searchone'],
        ],
        [
          'info',
          ['book'],
        ],
        [
          'chapter',
          ['toc'],
        ],
      ].map(([operation, args], index) => {
        const file = join(dir, `${index}.scenario.json`)
        writeFileSync(file, JSON.stringify({
          version: 1,
          sourceId: source.id,
          operation,
          args,
          exchanges: [],
          provenance: 'synthetic',
        }))
        return file
      })
      const checked = await checkSource(source, { files })
      expect(checked.status).toBe('failed')
      expect(checked.diagnostic?.field).toBe('chapter.items[1].chapterId')
      expect(checked.runs[0].evidence?.expected).toBe('missing')
    }
    finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('手写操作与 CLI 使用相同的具名参数校验', async () => {
    const result = runSource(yaoluku, 'search', { keyword: '书', page: 0 })
    await expect(result).rejects.toMatchObject({ field: 'operation.input.page' })
  })

  it.each([
    [
      'search',
      ['书', 1, {}],
      'scenario.args.env',
    ],
    [
      'info',
      ['a', 2],
      'scenario.args',
    ],
    [
      'chapter',
      ['a', false],
      'scenario.args.bookUrl',
    ],
    [
      'content',
      ['a', null, 'x'],
      'scenario.args.index',
    ],
  ] as const)('场景 %s 非法参数在请求前被拒绝', async (operation, args, field) => {
    const result = await replaySource(yaoluku, {
      version: 1,
      sourceId: yaoluku.id,
      operation,
      args: [...args],
      provenance: 'synthetic',
      exchanges: [],
    })
    expect(result.diagnostic).toMatchObject({ code: 'operation', field })
    expect(result.requests).toEqual([])
  })

  it('缺少导航回调的菜单仍可做 Node 调试，统计开关不替代 App 校验', async () => {
    const source = defineSource({
      id: 'menu',
      name: '菜单',
      url: 'https://example.com',
      operations: {
        async getDiscoveryEntries() {
          return [
            find.webview('书单', 'https://example.com/list', { intercept: true }),
          ]
        },
      },
    })
    const result = await runSource(source, 'getDiscoveryEntries', {}, { profile: true })
    expect(result.status).toBe('success')
    expect(result.profile?.discovery).toBeUndefined()
  })

  it('发现回放默认使用独立空缓存，也可按控件标题预置选项', async () => {
    const settings = find.settings({
      channel: find.select({
        title: '频道',
        options: ['全部', '文学'],
        default: '全部',
      }),
    })
    const source = defineSource({
      id: 'channels',
      name: '频道',
      url: 'https://example.org',
      operations: {
        getDiscoveryEntries: ctx => settings.entries(ctx),
      },
    })
    const scenario: Scenario = {
      version: 1,
      sourceId: source.id,
      operation: 'getfinds',
      args: [],
      provenance: 'synthetic',
      exchanges: [],
    }
    const seeded = await runSource(source, 'getDiscoveryEntries', {}, {
      scenario: {
        ...scenario,
        initialCache: { 频道: '文学' },
      },
    })
    expect(seeded.data).toMatchObject([
      { default: '文学' },
    ])
    const cancelled = await runSource(source, 'getDiscoveryEntries', {}, {
      signal: AbortSignal.abort(),
      profile: true,
    })
    expect(cancelled.diagnostic?.code).toBe('cancelled')
    expect(cancelled.profile).toBeDefined()
    const replay = await runOperation(source, 'getfinds', [], { scenario })
    expect(replay.data).toMatchObject([
      { default: '全部' },
    ])
  })

  it('dynamicBody 请求按忽略 body 的指纹回放，地址和请求头仍参与匹配', async () => {
    const url = 'https://example.com/api/ticket'
    const source = defineSource({
      id: 'volatile',
      name: '易变请求',
      url: 'https://example.com',
      operations: {
        async getContent(ctx) {
          const response = await ctx.http.post(url, {
            headers: { 'X-Client': 'web' },
            body: 'changed',
            dynamicBody: true,
          })
          return response.text
        },
      },
    })
    const expected = identifyRequest('post', url, {
      headers: { 'X-Client': 'web' },
      dynamicBody: true,
    })
    expect(expected.dynamicBody).toBe(true)
    const scenario: Scenario = {
      version: 1,
      sourceId: 'volatile',
      operation: 'content',
      args: [url],
      provenance: 'synthetic',
      exchanges: [
        {
          request: expected,
          response: {
            ...response('ok'),
            method: 'post',
          },
          charset: null,
          capturedAt: null,
        },
      ],
    }
    expect((await runOperation(source, 'content', [url], { scenario })).data).toBe('ok')
    scenario.exchanges[0].request = identifyRequest('post', url, {
      headers: { 'X-Client': 'web' },
      body: '',
    })
    expect((await runOperation(source, 'content', [url], { scenario })).diagnostic?.code).toBe('mismatch')
    scenario.exchanges[0].request = identifyRequest('post', url, {
      headers: { 'X-Client': 'other' },
      dynamicBody: true,
    })
    expect((await runOperation(source, 'content', [url], { scenario })).diagnostic?.code).toBe('mismatch')
    scenario.exchanges[0].request = identifyRequest('post', 'https://example.com/api/other', {
      headers: { 'X-Client': 'web' },
      dynamicBody: true,
    })
    expect((await runOperation(source, 'content', [url], { scenario })).diagnostic?.code).toBe('mismatch')
  })

  it('明确合成的 fqsk 两请求正文，匹配后续 URL 和 Referer', async () => {
    const url = 'https://aabook.xyz/read-1.html'
    const entry = '<script>ajaxGetContent("1"); var api="_getcontent.php?id="+chapid+"&v=sampleToken";</script><div id="chapter_content">内容读取中</div>'
    const scenario: Scenario = {
      version: 1,
      sourceId: 'fqsk',
      operation: 'content',
      args: [url],
      provenance: 'synthetic',
      exchanges: [
        exchange('get', url, entry),
        exchange('get', 'https://aabook.xyz/_getcontent.php?id=1&v=sampleToken', '<p>合成正文第一段</p>', {
          headers: { Referer: url },
        }),
      ],
    }
    const result = await runOperation(fqsk, 'content', [url], { scenario })
    expect(result.data).toBe('合成正文第一段')
    expect(result.requests).toHaveLength(2)
    const summary = JSON.stringify(summarizeRun(result))
    expect(summary).not.toContain('sampleToken')
    expect(summary).not.toContain('合成正文第一段')
    scenario.exchanges.pop()
    expect((await runOperation(fqsk, 'content', [url], { scenario })).diagnostic?.code).toBe('mismatch')
  })

  it('同 URL 重复响应按实际请求次序消费', async () => {
    const source = defineSource({
      id: 'sequence',
      name: '顺序',
      url: 'https://example.com',
      operations: {
        async getContent(ctx, { chapterId: url }) {
          const a = await ctx.http.get(url)
          const b = await ctx.http.get(url)
          return a.text + b.text
        },
      },
    })
    const url = 'https://example.com/read'
    const scenario: Scenario = {
      version: 1,
      sourceId: source.id,
      operation: 'content',
      args: [url],
      provenance: 'synthetic',
      exchanges: [
        exchange('get', url, '第一'),
        exchange('get', url, '第二'),
      ],
    }
    expect((await runOperation(source, 'content', [url], { scenario })).data).toBe('第一第二')
  })

  it('已有查询编码与重复字段保持，3xx 仅在显式选择时返回给书源', async () => {
    const url = 'https://example.com/read?existing=%20#part'
    const request = vi.fn(async () => ({
      ...response('', 302),
      body: 'AA==',
      headers: {
        location: ['/next'],
      },
    }))
    const source = defineSource({
      id: 'redirect',
      name: '跳转',
      url,
      operations: {
        async getContent(ctx, { chapterId, index }) {
          const result = await ctx.http.get(chapterId, {
            query: [
              ['q', 'A B'],
              ['q', ''],
              ['unused', undefined],
            ],
            followRedirects: false,
            throwOnHttpError: index !== 1,
          })
          return `${result.headers.location[0]}|${result.bodyBase64}|${result.text}`
        },
      },
    })
    const denied = await runOperation(source, 'content', [url], {
      transport: { request },
    })
    const allowed = await runOperation(source, 'content', [url, undefined, 1], {
      transport: { request },
    })
    expect(denied.diagnostic).toMatchObject({ code: 'http', statusCode: 302 })
    expect(allowed.data).toBe('/next|AA==|')
    expect(request).toHaveBeenLastCalledWith('get', 'https://example.com/read?existing=%20&q=A%20B&q=#part', expect.objectContaining({ followRedirects: false }))
    const invalid = await runOperation(source, 'content', [url, undefined, 1], {
      transport: {
        async request() { return response('', 0) },
      },
    })
    expect(invalid.diagnostic).toMatchObject({ code: 'response', requestId: 1 })
  })

  it('客户端地址和实际请求一致，配置隔离并拒绝跨源请求', async () => {
    const url = 'https://example.com'
    const request = vi.fn(async () => response('ok'))
    const source = defineSource({
      id: 'client',
      name: '客户端',
      url,
      operations: {
        async getContent(ctx) {
          const defaults = {
            baseUrl: `${url}/api/`,
            query: { lang: 'zh', drop: 1 },
            headers: { 'Accept': 'json', 'X-Test': 'a' },
          }
          const api = ctx.http.create(defaults)
          defaults.headers.Accept = 'changed'
          defaults.query.lang = 'changed'
          const path = '/books?raw=%20\'x\'#list'
          const query = [
            ['q', 'a b'],
            ['q', ''],
            ['drop', undefined],
          ] as const
          const address = api.url(path, query)
          expect(address).toBe(`${url}/api/books?raw=%20'x'&q=a%20b&q=&lang=zh#list`)
          await api(path, {
            query,
            headers: { 'accept': 'text', 'x-test': undefined },
          })
          expect(request).toHaveBeenLastCalledWith('get', address, {
            headers: { accept: 'text' },
          })
          await api('books', {
            method: 'HEAD',
            query: { lang: 'en' },
          })
          expect(request).toHaveBeenLastCalledWith('head', `${url}/api/books?lang=en&drop=1`, {
            headers: { 'accept': 'json', 'x-test': 'a' },
          })
          await api('https://elsewhere.invalid/books')
          return ''
        },
      },
    })
    await expect(createRuntime(source, {
      transport: { request },
    }).execute('getContent', { chapterId: url }))
      .rejects
      .toMatchObject({
        code: 'operation',
        context: { field: 'request.origin' },
      })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it.each([
    [undefined, '/robots.txt', 'https://mirror.example'],
    ['https://mirror.example', 'https://other.example/', 'https://mirror.example'],
    ['https://mirror.example', '/robots.txt', 'https://other.example'],
    ['http://mirror.example', '/robots.txt', 'http://mirror.example'],
  ])('会话拒绝不匹配的原点、页面或目标 %s %s %s', async (origin, page, target) => {
    const sessionRequest = vi.fn()
    const request = vi.fn()
    const source = defineSource({
      id: 'route',
      name: '会话隔离',
      url: 'https://source.example',
      operations: {
        async getContent(ctx) {
          return (await ctx.http(target, {
            session: { origin, page, tokenKey: 'test' },
          })).text
        },
      },
    })
    const runtime = createRuntime(source, {
      sessionRequest,
      transport: { request },
    })
    await expect(runtime.execute('getContent', { chapterId: '1' })).rejects.toMatchObject({
      context: { field: 'session.origin' },
    })
    expect(request).not.toHaveBeenCalled()
    expect(sessionRequest).not.toHaveBeenCalled()
  })

  it.each([null, 401])('会话 POST 缺少身份或收到 %s 时禁止重发', async (status) => {
    const url = 'https://example.com/read'
    const session = { page: '/', tokenKey: 'test', retryUnauthorizedAsGuest: true }
    const source = defineSource({
      id: 'sessionpost',
      name: '会话',
      url,
      operations: {
        async getContent(ctx) {
          const api = ctx.http.create({ baseUrl: 'https://example.com' })
          const options = {
            method: 'POST' as const,
            session,
            headers: { Authorization: 'ignored' },
            json: { page: 1 },
          }
          return (await api('/read', options)).text
        },
      },
    })
    const sessionRequest = vi.fn(async () => status
      ? response('', status)
      : null)
    const request = vi.fn()
    const runtime = createRuntime(source, {
      sessionRequest,
      transport: { request },
    })
    await expect(runtime.execute('getContent', { chapterId: url })).rejects.toMatchObject(status
      ? {
          code: 'http',
          context: { statusCode: status },
        }
      : {
          code: 'unsupported',
          context: { field: 'session.required' },
        })
    expect(sessionRequest).toHaveBeenCalledExactlyOnceWith('post', url, session, {
      headers: {},
      body: '{"page":1}',
      contentType: 'application/json; charset=utf-8',
    })
    expect(request).not.toHaveBeenCalled()
  })

  it('会话和 401 回退共享查询与业务头，认证信息由会话提供', async () => {
    const url = 'https://example.com/read?raw=%20'
    const session = { page: '/', tokenKey: 'test', retryUnauthorizedAsGuest: true }
    const source = defineSource({
      id: 'session',
      name: '会话',
      url,
      operations: {
        async getContent(ctx) {
          const response = await ctx.http.getWithSession(url, session, {
            query: { page: 1 },
            headers: { 'AUTHORIZATION': 'ignored', 'X-Test': 'first', 'x-test': 'last' },
            throwOnHttpError: false,
          })
          return response.text
        },
      },
    })
    const sessionGet = vi.fn(async () => response('', 401))
    const request = vi.fn(async () => response('guest', 404))
    const runtime = createRuntime(source, {
      sessionGet,
      transport: { request },
    })
    expect(await runtime.execute('getContent', { chapterId: url })).toBe('guest')
    const headers = { 'x-test': 'last' }
    expect(sessionGet).toHaveBeenCalledWith(`${url}&page=1`, session, headers)
    expect(request).toHaveBeenCalledWith('get', `${url}&page=1`, { headers })
  })

  it.each(['response.json', 'book.id'])('并行响应的 %s 错误关联被校验的请求', async (field) => {
    const url = 'https://example.com/read'
    const source = defineSource({
      id: 'responsejson',
      name: '响应解析',
      url,
      operations: {
        async getContent(ctx) {
          const [first] = await Promise.all([
            ctx.http.get(`${url}/first`),
            ctx.http.get(`${url}/second`),
          ])
          const parsed = ctx.parseJson(first)
          ctx.require(parsed, 'book.id', 'parse', first)
          return JSON.stringify(parsed)
        },
      },
    })
    const request = vi.fn(async (_method, target: string) => response(target.endsWith('/first')
      ? (field === 'book.id'
          ? 'null'
          : '{ incomplete')
      : '{"ok":true}'))
    const result = await runOperation(source, 'content', [url], {
      transport: { request },
    })
    expect(result.requests).toHaveLength(2)
    expect(result.diagnostic).toMatchObject({ code: 'parse', field, requestId: 1 })
    expect(JSON.stringify(result.diagnostic)).not.toContain('incomplete')
  })

  it.each([
    { method: 'POST' },
    { method: 'post' },
  ] as const)('页面 $method 使用 JSON，混用原始请求体在发送前失败', async (options) => {
    const url = 'https://example.com/'
    const source = defineSource({
      id: 'json',
      name: 'JSON',
      url,
      operations: {
        async getContent(ctx) {
          await ctx.fetchPage(url, {
            ...options,
            json: { page: 1 },
          })
          // @ts-expect-error JS 调用方也必须遵守互斥规则。
          await ctx.http.post(url, { json: null, body: 'raw' })
          return ''
        },
      },
    })
    const request = vi.fn(async () => response(''))
    const result = await runOperation(source, 'content', [url], {
      transport: { request },
    })
    expect(request).toHaveBeenCalledExactlyOnceWith('post', url, expect.objectContaining({ body: '{"page":1}', contentType: 'application/json; charset=utf-8' }))
    expect(result.diagnostic).toMatchObject({ code: 'operation', field: 'request.json' })
  })

  it('未编码表单用 UTF-8 或 GBK 共同准备，非法组合在发出请求前失败', async () => {
    const url = 'https://example.com/search'
    const source = defineSource({
      id: 'form',
      name: '表单',
      url,
      operations: {
        async search(ctx, { keyword, page }) {
          if (page === 3) {
            await ctx.http.post(url, {
              body: 'raw=1',
              // @ts-expect-error 非 TypeScript 消费者的运行时输入也必须拒绝。
              form: { q: keyword },
            })
          }
          else {
            await ctx.http.post(url, {
              form: [
                ['q', keyword],
                ['empty', ''],
              ],
              formEncoding: page === 2
                ? 'gbk'
                : 'utf-8',
            })
          }
          return []
        },
      },
    })
    const request = vi.fn(async () => response(''))
    for (const [page, body] of [
      [1, 'q=%E6%88%91%E7%9A%84%20%26&empty='],
      [2, 'q=%CE%D2%B5%C4%20%26&empty='],
    ] as const) {
      const result = await runOperation(source, 'search', ['我的 &', page], {
        transport: { request },
      })
      expect(result.status).toBe('empty')
      expect(request).toHaveBeenLastCalledWith('post', url, expect.objectContaining({ body, contentType: 'application/x-www-form-urlencoded' }))
    }
    const invalid = await runOperation(source, 'search', ['我的 &', 3], {
      transport: { request },
    })
    expect(invalid.diagnostic).toMatchObject({ code: 'operation', field: 'request.form' })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it.each([
    'login',
    'getloginurl',
    'gethelp',
    'protocol',
    'offline',
  ] as const)('%s 明确不支持，不静默访问网络', async (kind) => {
    const fetch = vi.fn()
    const login = vi.fn(async () => true)
    const getLogin = vi.fn(async () => null)
    const source = defineSource({
      id: 'restricted',
      name: '受限操作',
      url: 'https://example.com',
      operations: { login, getLogin },
    })
    vi.stubGlobal('fetch', fetch)
    const result = kind === 'login' || kind === 'getloginurl' || kind === 'gethelp'
      ? await runOperation(source, kind, [])
      : await runOperation(fqsk, 'info', [
          kind === 'protocol'
            ? 'https2://aabook.xyz/book-1.html'
            : 'https://aabook.xyz/book-1.html',
        ])
    const field = kind === 'protocol'
      ? 'request.protocol'
      : kind === 'offline'
        ? 'network.authorization'
        : 'operation'
    expect(result.diagnostic).toMatchObject({ code: 'unsupported', field })
    expect(login).not.toHaveBeenCalled()
    expect(getLogin).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('目录完整性与执行预算', () => {
  const origin = 'https://wap.po18x.vip'
  const a = `${origin}/catalog/a`
  const b = `${origin}/catalog/b`
  function page(ids: number[], next?: string) {
    return `<ul class="chapters">${ids.map(id => `<li><a href="/read/${id}">第${id}章</a></li>`).join('')}</ul><div class="page">${next
      ? `<a href="${next}">下一页</a>`
      : ''}</div>`
  }
  it.each([
    'normal',
    'self',
    'cycle',
    'budget',
    'http',
  ] as const)('%s 使用真实 po18x 操作有限结束，不返回部分成功', async (kind) => {
    const scenario: Scenario = {
      version: 1,
      sourceId: 'po18x',
      operation: 'chapter',
      args: [a],
      provenance: 'synthetic',
      exchanges: [
        exchange('get', a, page([1], kind === 'self'
          ? a
          : 'b')),
      ],
    }
    if (kind !== 'self') {
      scenario.exchanges.push(exchange('get', b, page([1, 2], kind === 'cycle'
        ? a
        : undefined), undefined, kind === 'http'
        ? 503
        : 200))
    }
    const result = await runOperation(po, 'chapter', [a], {
      scenario,
      maxPages: kind === 'budget'
        ? 1
        : 100,
    })
    if (kind === 'normal') {
      expect((result.data as { index: number, chapterId: string }[]).map(item => [item.index, item.chapterId])).toEqual([
        [0, `${origin}/read/1`],
        [1, `${origin}/read/2`],
      ])
    }
    else {
      expect(result.status).toBe('failed')
      expect(result.data).toBeUndefined()
      expect(result.diagnostic?.code).toBe(kind === 'budget'
        ? 'budget'
        : kind === 'http'
          ? 'http'
          : 'pagination')
    }
    expect(result.requests.length).toBeLessThanOrEqual(2)
  })

  it('webView 后的 HTTP 失配保留场景中的第二个交换序号', async () => {
    const url = 'https://example.org/read'
    const source = defineSource({
      id: 'reader',
      name: '阅读页',
      url,
      operations: {
        async getContent(ctx) {
          await ctx.browser.load({ url, script: '"ok"' })
          return (await ctx.http.get(`${url}/other`)).text
        },
      },
    })
    const result = await replaySource(source, {
      version: 1,
      sourceId: source.id,
      operation: 'content',
      args: [url],
      provenance: 'synthetic',
      exchanges: [
        exchange('webview', url, '<p>正文</p>'),
        exchange('get', url, '正文'),
      ],
    })
    expect(result.diagnostic).toMatchObject({ field: 'scenario.requests', reason: 'address-mismatch', requestId: 2 })
  })

  it('回放 WebView 指纹忽略头名称大小写，仍区分值和缺省头', () => {
    const url = 'https://example.org/read'
    const fingerprint = (headers: Record<string, string>) => identifyRequest('webview', url, { headers }).fingerprint
    expect(fingerprint({ Referer: url })).toBe(fingerprint({ referer: url }))
    expect(fingerprint({ Referer: url })).not.toBe(fingerprint({ referer: 'https://example.org/' }))
    expect(fingerprint({})).not.toBe(fingerprint({ Referer: 'https://example.org/' }))
  })

  it.each(['request', 'operation'] as const)('回放 WebView 同步脚本服从 %s 截止时间，超时后不能继续请求', async (kind) => {
    const url = 'https://example.org/read'
    const source = defineSource({
      id: 'reader',
      name: '阅读页',
      url,
      operations: {
        async getContent(ctx) {
          try {
            await ctx.browser.load({ url, script: '(() => { const end = Date.now() + 150; while (Date.now() < end) {} return "迟到" })()' })
          }
          catch {}
          return (await ctx.http.get(url)).text
        },
      },
    })
    const scenario: Scenario = {
      version: 1,
      sourceId: source.id,
      operation: 'content',
      args: [url],
      provenance: 'synthetic',
      exchanges: [
        exchange('webview', url, '<p>正文</p>'),
        exchange('get', url, '迟到'),
      ],
    }
    const result = await runOperation(source, 'content', [url], {
      scenario,
      requestMs: kind === 'request'
        ? 20
        : 1000,
      operationMs: kind === 'operation'
        ? 80
        : 1000,
    })
    expect(result.diagnostic).toMatchObject({ code: 'timeout', field: `${kind}.deadline`, requestId: 1 })
    expect(result.requests).toHaveLength(1)
    expect(result.data).toBeUndefined()
  })

  it.each(['request', 'operation', 'cancel'] as const)('%s 终止永不返回请求，迟到响应不能再请求或写盘', async (kind) => {
    vi.useFakeTimers()
    const root = mkdtempSync(join(tmpdir(), 'qysg-cancel-'))
    const output = join(root, 'records')
    const controller = new AbortController()
    let resolveLate!: (value: TransportResponse) => void
    const request = vi.fn(() => new Promise<TransportResponse>((resolve) => {
      resolveLate = resolve
    }))
    const source = defineSource({
      id: 'late',
      name: '迟到',
      url: a,
      operations: {
        async getContent(ctx, { chapterId: url }) {
          await ctx.http.get(url)
          return (await ctx.http.get(url)).text
        },
      },
    })
    const remove = vi.spyOn(controller.signal, 'removeEventListener')
    try {
      const pending = recordOperation(source, 'content', [a], output, {
        transport: { request },
        signal: controller.signal,
        requestMs: kind === 'request'
          ? 20
          : 100,
        operationMs: kind === 'operation'
          ? 20
          : 200,
      })
      await vi.advanceTimersByTimeAsync(0)
      if (kind === 'cancel')
        controller.abort()
      else await vi.advanceTimersByTimeAsync(21)
      const { result, path } = await pending
      expect(result.diagnostic?.code).toBe(kind === 'cancel'
        ? 'cancelled'
        : 'timeout')
      expect(result.diagnostic?.field).toBe(kind === 'cancel'
        ? 'operation.signal'
        : kind === 'request'
          ? 'request.deadline'
          : 'operation.deadline')
      expect(result.budget).toEqual({
        requestMs: kind === 'request'
          ? 20
          : 100,
        operationMs: kind === 'operation'
          ? 20
          : 200,
        maxPages: 100,
      })
      expect(path).toBeUndefined()
      resolveLate(response('迟到正文'))
      await vi.advanceTimersByTimeAsync(1)
      expect(request).toHaveBeenCalledTimes(1)
      expect(result.exchanges).toHaveLength(0)
      expect(existsSync(output)).toBe(false)
      expect(remove).toHaveBeenCalledWith('abort', expect.any(Function))
      expect(vi.getTimerCount()).toBe(0)
    }
    finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('并发本地操作使用不同 DOM，不残留全局 document/http', async () => {
    const before = [
      globalThis.document,
      Reflect.get(globalThis, 'http'),
    ]
    const documents: Document[] = []
    const source = defineSource({
      id: 'isolated',
      name: '隔离',
      url: a,
      operations: {
        async getContent(ctx, { chapterId: url }) {
          const page = ctx.parsePage((await ctx.http.get(url)).text)
          documents.push(page.raw!.ownerDocument)
          return page.text()
        },
      },
    })
    const results = await Promise.all(['甲', '乙'].map(text => runOperation(source, 'content', [a], {
      transport: {
        async request() {
          await Promise.resolve()
          return response(`<p>${text}</p>`)
        },
      },
    })))
    expect(results.map(result => result.data)).toEqual(['甲', '乙'])
    expect(documents[0]).not.toBe(documents[1])
    expect([
      globalThis.document,
      Reflect.get(globalThis, 'http'),
    ]).toEqual(before)
  })

  it('操作截止时间不会随连续请求重新计时，不接受部分目录', async () => {
    vi.useFakeTimers()
    const request = vi.fn(() => new Promise<TransportResponse>((resolve) => {
      setTimeout(() => resolve(response(page([1], b))), 12)
    }))
    const pending = runOperation(po, 'chapter', [a], {
      transport: { request },
      requestMs: 100,
      operationMs: 20,
    })
    await vi.advanceTimersByTimeAsync(21)
    const result = await pending
    expect(result.diagnostic).toMatchObject({ code: 'timeout', field: 'operation.deadline', requestId: 2 })
    expect(result.data).toBeUndefined()
    expect(result.exchanges).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(request).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('明确的编码支持范围', () => {
  it('分别校验 Base64 字节与 UTF-8 文本', () => {
    expect([
      ...decodeBase64('/w=='),
    ]).toEqual([255])
    expect(() => decodeBase64Utf8('/w==')).toThrow(EncodingError)
    for (const value of ['AAA', 'A===', '=AAA', '!!!!'])
      expect(() => decodeBase64(value)).toThrow(EncodingError)
  })

  it('已确认 GBK 字节和 UTF-8；不可表示字符及旧未支持编码明确拒绝', () => {
    expect([
      ...encodeText('我的', 'gbk'),
    ]).toEqual([0xCE, 0xD2, 0xB5, 0xC4])
    expect(percentEncodeGBK('A&B+C#D')).toBe('A%26B%2BC%23D')
    expect([
      ...encodeText('中', 'utf-8'),
    ]).toEqual([0xE4, 0xB8, 0xAD])
    for (const [text, encoding] of [
      ['A🙂B', 'gbk'],
      ['é', 'windows-1252'],
      ['A', 'utf-16le'],
    ] as const)
      expect(() => encodeText(text, encoding)).toThrow(EncodingError)
  })
})
