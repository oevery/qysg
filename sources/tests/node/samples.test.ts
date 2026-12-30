// @vitest-environment node

import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineSource } from '@oevery/qysg-source-kit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { runOperation } from '../../../source-kit/src/node/run'
import { importSample, loadScenario, recordOperation } from '../../../source-kit/src/node/samples'
import fqsk from '../../src/fqsk'
import po from '../fixtures/po18x/legacy/src/po18x'
import { exchange, fixture } from '../sources/scenarios'

const dirs: string[] = []
afterEach(() => {
  vi.unstubAllGlobals()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'qysg-samples-'))
  dirs.push(dir)
  return dir
}
const url = 'https://aabook.xyz/book-6580.html'

describe('样本导入与操作录制', () => {
  it('失败、请求后兜底和其他操作的空交换均不生成录制', async () => {
    const root = sandbox()
    const source = defineSource({
      id: 'demo',
      name: '示例',
      url: 'https://example.com',
      operations: {
        async getDiscoveryEntries() { throw new Error('菜单生成失败') },
        async getHelp(ctx) {
          await ctx.http('https://example.com/help').catch(() => undefined)
          return '离线说明'
        },
        async getContent() { return '本地正文' },
      },
    })
    const failed = await recordOperation(source, 'getfinds', [], root)
    expect(failed.result.status).toBe('failed')
    const fallback = await recordOperation(source, 'gethelp', [], root)
    expect(fallback.result.status).toBe('success')
    expect(fallback.result.requests).toHaveLength(1)
    const content = await recordOperation(source, 'content', ['chapter'], root)
    expect(content.result.status).toBe('success')
    expect(readdirSync(root)).toEqual([])
  })

  it('无源、无请求元数据也能导入原始页面，未知字段为空且不冒充完整回放', () => {
    const root = sandbox()
    const file = join(root, 'outside.html')
    writeFileSync(file, '<p>外部保存页面</p>')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const imported = importSample(file, join(root, 'imports'))
    const metadata = JSON.parse(readFileSync(join(imported, 'sample.json'), 'utf8'))
    expect(metadata).toMatchObject({
      status: 'candidate',
      sourceId: null,
      url: null,
      statusCode: null,
      charset: null,
      capturedAt: null,
      request: null,
    })
    expect(readFileSync(join(imported, 'response.html'), 'utf8')).toBe('<p>外部保存页面</p>')
    expect(() => loadScenario(join(imported, 'sample.json'))).toThrow(/不完整/)
    const known = importSample(file, join(root, 'imports'), {
      sourceId: 'unregistered',
      url: 'https://example.com/page',
      statusCode: 200,
      charset: 'utf-8',
      capturedAt: '2026-01-01T00:00:00Z',
    })
    expect(JSON.parse(readFileSync(join(known, 'sample.json'), 'utf8'))).toMatchObject({
      sourceId: 'unregistered',
      url: 'https://example.com/page',
      statusCode: 200,
      charset: 'utf-8',
      capturedAt: '2026-01-01T00:00:00Z',
      request: null,
    })
    expect(known).not.toBe(imported)
    expect(readFileSync(join(imported, 'response.html'), 'utf8')).toBe('<p>外部保存页面</p>')
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([
    'success',
    '503',
    'verification',
    'parser',
  ] as const)('%s 保护旧成功样本，失败响应保留候选，持久化场景可重放', async (kind) => {
    const root = sandbox()
    const old = join(root, 'existing.html')
    writeFileSync(old, '已有成功样本')
    const digest = createHash('sha256').update(readFileSync(old)).digest('hex')
    const data = kind === 'success'
      ? fixture('fqsk', 'info')
      : kind === 'verification'
        ? '<h1>请完成验证</h1>'
        : '<p>尚未完成解析器的页面</p>'
    const http = exchange('get', url, data, undefined, kind === '503'
      ? 503
      : 200).response
    http.headers = {
      'sEt-CoOkIe': ['private-cookie-value'],
      'COOKIE': ['private-cookie-value'],
      'Authorization': ['private-auth-value'],
      'PROXY-AUTHORIZATION': ['private-proxy-auth-value'],
      'content-type': ['text/html; charset=utf-8'],
    }
    const { result, path } = await recordOperation(fqsk, 'info', [url], root, {
      transport: {
        async request() {
          return http
        },
      },
    })
    expect(result.status).toBe(kind === 'success'
      ? 'success'
      : 'failed')
    expect(path).toBeDefined()
    expect(path).toContain(kind === 'success'
      ? 'recording-'
      : 'candidate-')
    expect(readFileSync(join(path!, 'response-1.html'), 'utf8')).toBe(data)
    const stored = readFileSync(join(path!, 'scenario.json'), 'utf8')
    expect(stored).not.toContain('private-')
    const scenario = loadScenario(join(path!, 'scenario.json'))
    expect(scenario.exchanges[0].response.headers).toEqual({
      'content-type': ['text/html; charset=utf-8'],
    })
    expect(scenario.provenance).toBe('synthetic')
    const replayed = await runOperation(fqsk, 'info', [url], { scenario })
    expect(replayed.status).toBe(result.status)
    expect(replayed.diagnostic?.code).toBe(result.diagnostic?.code)
    if (kind === 'success') {
      writeFileSync(join(path!, 'response-1.html'), new Uint8Array([0xFF]))
      expect(() => loadScenario(join(path!, 'scenario.json'))).toThrow()
    }
    expect(createHash('sha256').update(readFileSync(old)).digest('hex')).toBe(digest)
    expect(readdirSync(root).some(name => name.startsWith('.sample-'))).toBe(false)
  })

  it('文件写入失败成为非成功报告，不改旧文件；网络拒绝不生成假成功样本', async () => {
    const root = sandbox()
    const target = join(root, 'existing.html')
    writeFileSync(target, '旧数据')
    const failed = await recordOperation(fqsk, 'info', [url], target, {
      transport: {
        async request() {
          return exchange('get', url, fixture('fqsk', 'info')).response
        },
      },
    })
    expect(failed.result.diagnostic).toMatchObject({ code: 'io', field: 'sample.write' })
    expect(failed.path).toBeUndefined()
    expect(readFileSync(target, 'utf8')).toBe('旧数据')
    const rejected = await recordOperation(fqsk, 'info', [url], join(root, 'no-output'), {
      transport: {
        async request() {
          throw new Error('private upstream error')
        },
      },
    })
    expect(rejected.result.diagnostic?.code).toBe('transport')
    expect(rejected.path).toBeUndefined()
    expect(existsSync(join(root, 'no-output'))).toBe(false)
  })

  it.each(['sort/1_1/', 'top/dayvisit_1/'])('po18x %s 验证页仅保留失败候选，有效空列表可录制并回放', async (path) => {
    const root = sandbox()
    const old = join(root, 'existing.html')
    writeFileSync(old, '已有成功样本')
    const url = `https://wap.po18x.vip/${path}`
    const args = [url, 1]
    for (const invalid of [true, false]) {
      const data = invalid ? '<h1>请完成验证</h1><p>访问受限</p>' : '<div class="branch_menu"><h3>小说列表</h3><p>没有相关书籍</p></div>'
      const saved = await recordOperation(po, 'find', args, root, {
        transport: {
          async request() {
            return exchange('get', url, data).response
          },
        },
      })
      expect(saved.result.status).toBe(invalid ? 'failed' : 'empty')
      expect(saved.path).toContain(invalid ? 'candidate-' : 'recording-')
      const stored = JSON.parse(readFileSync(join(saved.path!, 'scenario.json'), 'utf8'))
      expect(stored.status).toBe(invalid ? 'failed' : 'empty')
      expect(readFileSync(join(saved.path!, 'response-1.html'), 'utf8')).toBe(data)
      const replayed = await runOperation(po, 'find', args, {
        scenario: loadScenario(join(saved.path!, 'scenario.json')),
      })
      expect(replayed.status).toBe(invalid ? 'failed' : 'empty')
      if (invalid) {
        const diagnostic = {
          code: 'parse',
          sourceId: 'po18x',
          operation: 'find',
          requestId: 1,
          field: 'find.list',
        }
        expect(saved.result.diagnostic).toEqual(diagnostic)
        expect(replayed.diagnostic).toEqual(diagnostic)
      }
      else {
        expect(saved.result.data).toEqual([])
        expect(replayed.data).toEqual([])
        expect(replayed.diagnostic).toBeUndefined()
      }
      expect(readFileSync(old, 'utf8')).toBe('已有成功样本')
    }
  })

  it('网络边界严格解码，非法字节不能保存为成功样本', async () => {
    const root = sandbox()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([0xFF]), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    })))
    const { result, path } = await recordOperation(fqsk, 'info', [url], join(root, 'records'), { network: true })
    expect(result.diagnostic).toMatchObject({ code: 'encoding', field: 'response.charset' })
    expect(path).toBeUndefined()
    expect(existsSync(join(root, 'records'))).toBe(false)
  })

  it('真实网络封装用已确认的 GBK 字节解码，保存已知字符集和原始字节', async () => {
    const bytes = new Uint8Array([
      ...new TextEncoder().encode('<div class="cataloginfo"><h3>'),
      0xCE,
      0xD2,
      0xB5,
      0xC4,
      ...new TextEncoder().encode('</h3></div>'),
    ])
    vi.stubGlobal('fetch', vi.fn(async () => new Response(bytes, {
      headers: { 'Content-Type': 'text/html; charset=gbk' },
    })))
    const result = await runOperation(po, 'info', ['https://wap.po18x.vip/book/123027/'], { network: true })
    expect(result.status).toBe('success')
    expect(result.data).toMatchObject({ name: '我的' })
    expect(result.exchanges[0].charset).toBe('gbk')
    expect(result.exchanges[0].response.body).not.toBe('')
  })
})
