// @vitest-environment node

import type { Scenario } from '#src/node/run'
import type { HttpResponse } from '#src/types/index'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { identifyRequest, runSource, summarizeRun } from '#src/node/run'
import { recordOperation } from '#src/node/samples'
import { encodeText, percentEncodeGBK } from '#src/source-kit/encoding'
import { EncodingError } from '#src/source-kit/errors'
import { defineSource } from '#src/source-kit/source-definition'
import xku from '#src/sources/69xku'
import alice from '#src/sources/alicesw'
import fqsk from '#src/sources/fqsk'
import po from '#src/sources/po18x'
import { exchange, fixture, legacyScenario } from '../sources/scenarios'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function response(data: string, statusCode = 200): HttpResponse {
  return { data, statusCode, headers: {}, body: '', method: 'get', statusMessage: '' }
}

describe('操作执行、匹配和诊断', () => {
  it.each([alice, xku, po, fqsk])('$id 本地录制边界与请求回放的详情语义一致', async (source) => {
    let scenario: Scenario
    if (source.id === 'alicesw') {
      const url = `${alice.url}/api/v1/books/47802`
      const detail = readFileSync(new URL('../fixtures/alicesw/info-live-response-2.json', import.meta.url), 'utf8')
      scenario = { version: 1, sourceId: source.id, operation: 'info', args: [url], provenance: 'synthetic', exchanges: [exchange('get', `${url}?zh=hans`, detail)] }
    }
    else if (source.id === 'fqsk') {
      const url = 'https://aabook.xyz/book-6580.html'
      scenario = { version: 1, sourceId: source.id, operation: 'info', args: [url], provenance: 'synthetic', exchanges: [exchange('get', url, fixture('fqsk', 'info'))] }
    }
    else {
      scenario = legacyScenario(source.id, 'info')
    }
    const recorded = await runSource(source, 'info', scenario.args, { transport: { request: vi.fn(async () => scenario.exchanges[0].response) } })
    const replayed = await runSource(source, 'info', scenario.args, { scenario })
    expect(recorded.status).toBe('success')
    expect(replayed.data).toEqual(recorded.data)
    expect(recorded.requests).toEqual([{ requestId: 1, method: 'get', statusCode: 200 }])
  })

  it.each([
    [alice, 'https://www.alicesw.com/api/v1/search/books?q=A%26B%2BC%23D&sort=relevance&page=1&page_size=12&zh=hans', undefined],
    [xku, 'https://www.69xku.com/search/', 'searchkey=A%26B%2BC%23D&action=login&submit='],
    [po, 'https://wap.po18x.vip/s.php', 's=A%26B%2BC%23D&type=articlename'],
    [fqsk, 'https://aabook.xyz/search.html?searchword=A%26B%2BC%23D&page=1', undefined],
  ] as const)('$id 搜索保留特殊关键词的实际 URL/body', async (source, expectedUrl, expectedBody) => {
    const request = vi.fn(async () => response(source.id === 'alicesw' ? readFileSync(new URL('../fixtures/alicesw/search-live-response-1.json', import.meta.url), 'utf8') : fixture(source.id, 'search')))
    const result = await runSource(source, 'search', ['A&B+C#D', 1], { transport: { request } })
    expect(result.status).toBe('success')
    const [method, url, opts] = request.mock.calls[0] as unknown as [string, string, { body?: string }]
    expect(url).toBe(expectedUrl)
    expect(method).toBe(expectedBody ? 'post' : 'get')
    expect(opts.body).toBe(expectedBody)
  })

  it.each(['method', 'url', 'body', 'missing', 'extra'] as const)('%s 不匹配必须失败且无网络回退', async (kind) => {
    const scenario = legacyScenario('69xku', 'search')
    if (kind === 'missing') {
      scenario.exchanges = []
    }
    else if (kind === 'extra') {
      scenario.exchanges.push(structuredClone(scenario.exchanges[0]))
    }
    else {
      scenario.exchanges[0].request = identifyRequest(kind === 'method' ? 'get' : 'post', kind === 'url' ? 'https://www.69xku.com/wrong/' : 'https://www.69xku.com/search/', { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: kind === 'body' ? 'wrong' : 'searchkey=%E6%88%91%E7%9A%84&action=login&submit=' })
    }
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const result = await runSource(xku, 'search', scenario.args, { scenario })
    expect(result.status).toBe('failed')
    expect(result.diagnostic).toMatchObject({ code: 'mismatch', sourceId: '69xku', operation: 'search', requestId: expect.any(Number) })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('明确合成的 fqsk 两请求正文，匹配后续 URL 和 Referer', async () => {
    const url = 'https://aabook.xyz/read-1.html'
    const entry = '<script>ajaxGetContent("1"); var api="_getcontent.php?id="+chapid+"&v=sampleToken";</script><div id="chapter_content">内容读取中</div>'
    const scenario: Scenario = { version: 1, sourceId: 'fqsk', operation: 'content', args: [url], provenance: 'synthetic', exchanges: [exchange('get', url, entry), exchange('get', 'https://aabook.xyz/_getcontent.php?id=1&v=sampleToken', '<p>合成正文第一段</p>', { headers: { Referer: url } })] }
    const result = await runSource(fqsk, 'content', [url], { scenario })
    expect(result.data).toBe('合成正文第一段')
    expect(result.requests).toHaveLength(2)
    const summary = JSON.stringify(summarizeRun(result))
    expect(summary).not.toContain('sampleToken')
    expect(summary).not.toContain('合成正文第一段')
    scenario.exchanges.pop()
    expect((await runSource(fqsk, 'content', [url], { scenario })).diagnostic?.code).toBe('mismatch')
  })

  it('同 URL 重复响应按实际请求次序消费', async () => {
    const source = defineSource({ id: 'sequence', name: '顺序', url: 'https://example.com', operations: { async content(ctx, url) {
      const a = await ctx.http.get(url)
      const b = await ctx.http.get(url)
      return a.data + b.data
    } } })
    const url = 'https://example.com/read'
    const scenario: Scenario = { version: 1, sourceId: source.id, operation: 'content', args: [url], provenance: 'synthetic', exchanges: [exchange('get', url, '第一'), exchange('get', url, '第二')] }
    expect((await runSource(source, 'content', [url], { scenario })).data).toBe('第一第二')
  })

  it.each(['login', 'getloginurl', 'gethelp', 'protocol', 'offline'] as const)('%s 明确不支持，不静默访问网络', async (kind) => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const result = kind === 'login' || kind === 'getloginurl' || kind === 'gethelp'
      ? await runSource(alice, kind, [])
      : await runSource(fqsk, 'info', [kind === 'protocol' ? 'https2://aabook.xyz/book-1.html' : 'https://aabook.xyz/book-1.html'])
    expect(result.diagnostic?.code).toBe('unsupported')
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('目录完整性与执行预算', () => {
  const origin = 'https://wap.po18x.vip'
  const a = `${origin}/catalog/a`
  const b = `${origin}/catalog/b`
  function page(ids: number[], next?: string) {
    return `<ul class="chapters">${ids.map(id => `<li><a href="/read/${id}">第${id}章</a></li>`).join('')}</ul><div class="page">${next ? `<a href="${next}">下一页</a>` : ''}</div>`
  }
  it.each(['normal', 'self', 'cycle', 'budget', 'http'] as const)('%s 使用真实 po18x 操作有限结束，不返回部分成功', async (kind) => {
    const scenario: Scenario = { version: 1, sourceId: 'po18x', operation: 'chapter', args: [a], provenance: 'synthetic', exchanges: [exchange('get', a, page([1], kind === 'self' ? a : 'b'))] }
    if (kind !== 'self')
      scenario.exchanges.push(exchange('get', b, page([1, 2], kind === 'cycle' ? a : undefined), undefined, kind === 'http' ? 503 : 200))
    const result = await runSource(po, 'chapter', [a], { scenario, maxPages: kind === 'budget' ? 1 : 100 })
    if (kind === 'normal') {
      expect((result.data as { index: number, chapterId: string }[]).map(item => [item.index, item.chapterId])).toEqual([[0, `${origin}/read/1`], [1, `${origin}/read/2`]])
    }
    else {
      expect(result.status).toBe('failed')
      expect(result.data).toBeUndefined()
      expect(result.diagnostic?.code).toBe(kind === 'budget' ? 'budget' : kind === 'http' ? 'http' : 'pagination')
    }
    expect(result.requests.length).toBeLessThanOrEqual(2)
  })

  it.each(['request', 'operation', 'cancel'] as const)('%s 终止永不返回请求，迟到响应不能再请求或写盘', async (kind) => {
    vi.useFakeTimers()
    const root = mkdtempSync(join(tmpdir(), 'qysg-cancel-'))
    const output = join(root, 'records')
    const controller = new AbortController()
    let resolveLate!: (value: HttpResponse) => void
    const request = vi.fn(() => new Promise<HttpResponse>((resolve) => {
      resolveLate = resolve
    }))
    const source = defineSource({ id: 'late', name: '迟到', url: a, operations: { async content(ctx, url) {
      await ctx.http.get(url)
      return (await ctx.http.get(url)).data
    } } })
    const remove = vi.spyOn(controller.signal, 'removeEventListener')
    try {
      const pending = recordOperation(source, 'content', [a], output, { transport: { request }, signal: controller.signal, requestMs: kind === 'request' ? 20 : 100, operationMs: kind === 'operation' ? 20 : 200 })
      await vi.advanceTimersByTimeAsync(0)
      if (kind === 'cancel')
        controller.abort()
      else await vi.advanceTimersByTimeAsync(21)
      const { result, path } = await pending
      expect(result.diagnostic?.code).toBe(kind === 'cancel' ? 'cancelled' : 'timeout')
      expect(result.diagnostic?.field).toBe(kind === 'cancel' ? 'operation.signal' : kind === 'request' ? 'request.deadline' : 'operation.deadline')
      expect(result.budget).toEqual({ requestMs: kind === 'request' ? 20 : 100, operationMs: kind === 'operation' ? 20 : 200, maxPages: 100 })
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
    const before = [globalThis.document, globalThis.http]
    const documents: Document[] = []
    const source = defineSource({ id: 'isolated', name: '隔离', url: a, operations: { async content(ctx, url) {
      const page = ctx.parsePage((await ctx.http.get(url)).data)
      documents.push(page.raw!.ownerDocument)
      return page.text()
    } } })
    const results = await Promise.all(['甲', '乙'].map(text => runSource(source, 'content', [a], { transport: { async request() {
      await Promise.resolve()
      return response(`<p>${text}</p>`)
    } } })))
    expect(results.map(result => result.data)).toEqual(['甲', '乙'])
    expect(documents[0]).not.toBe(documents[1])
    expect([globalThis.document, globalThis.http]).toEqual(before)
  })

  it('操作截止时间不会随连续请求重新计时，不接受部分目录', async () => {
    vi.useFakeTimers()
    const request = vi.fn(() => new Promise<HttpResponse>((resolve) => {
      setTimeout(() => resolve(response(page([1], b))), 12)
    }))
    const pending = runSource(po, 'chapter', [a], { transport: { request }, requestMs: 100, operationMs: 20 })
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
  it('已确认 GBK 字节和 UTF-8；不可表示字符及旧未支持编码明确拒绝', () => {
    expect([...encodeText('我的', 'gbk')]).toEqual([0xCE, 0xD2, 0xB5, 0xC4])
    expect(percentEncodeGBK('A&B+C#D')).toBe('A%26B%2BC%23D')
    expect([...encodeText('中', 'utf-8')]).toEqual([0xE4, 0xB8, 0xAD])
    for (const [text, encoding] of [['A🙂B', 'gbk'], ['é', 'windows-1252'], ['A', 'utf-16le']] as const)
      expect(() => encodeText(text, encoding)).toThrow(EncodingError)
  })
})
