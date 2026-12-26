// @vitest-environment node

import { defineSource } from '@oevery/qysg-source-kit'
import { Window } from 'happy-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FlutterJSBridge } from '../../../source-kit/src/app/bridge'
import { installApp } from '../../../source-kit/src/app/install'
import { integrationTimeout, runNode } from '../../../source-kit/tests/node/process'

const meta = { id: 'contract', name: '契约', url: 'https://example.com' }

afterEach(() => vi.unstubAllGlobals())

describe('源契约与 App 适配', () => {
  it('具名调试仅在真实安装边界映射数字，不推断或新增调试输出', async () => {
    const dom = new Window()
    const callHandler = vi.fn().mockResolvedValue(null)
    const target: Record<string, any> = {
      flutter_inappwebview: { callHandler },
    }
    vi.stubGlobal('document', dom.document)
    vi.stubGlobal('window', target)
    try {
      installApp(defineSource({
        ...meta,
        operations: {
          async search(ctx) {
            ctx.parsePage('<p>列表</p>', 'list')
            ctx.parsePage('<p>详情</p>', 'info')
            ctx.parsePage('<p>目录</p>', 'chapter')
            ctx.parsePage('<p>正文</p>', 'content')
            return []
          },
          async getBook(ctx, { bookUrl }) {
            ctx.parsePage('<p>未指定调试</p>')
            return {
              bookUrl,
              name: '无调试',
              author: '',
              kind: '',
              coverUrl: '',
              intro: '',
              tocUrl: bookUrl,
              wordCount: '',
              type: '0',
              latestChapterTitle: '',
            }
          },
        },
      }))
      expect(await target.search('key', 1)).toBe('[]')
      await target.info('https://example.com/book')
      expect(callHandler.mock.calls.filter(([handler]) => handler === 'text')).toEqual([
        ['text', 0, '<p>列表</p>'],
        ['text', 1, '<p>详情</p>'],
        ['text', 2, '<p>目录</p>'],
        ['text', 3, '<p>正文</p>'],
      ])
      await new FlutterJSBridge().text(0, '数值入口兼容')
      expect(callHandler).toHaveBeenLastCalledWith('text', 0, '数值入口兼容')
    }
    finally {
      await dom.happyDOM.close()
    }
  })

  it('纯 Node 可导入四源与桥接模块，不创建原生服务或全局函数', () => {
    const script = [
      'const keys = ["window", "http", "flutterBridge", "cache", "cookie", "search"];',
      'const before = keys.map(key => globalThis[key]);',
      'for (const name of ["fqsk/index", "alicesw/index", "yaoluku/index", "po18x/index"]) await import("./src/" + name + ".ts");',
      'await import("../source-kit/src/app/bridge.ts");',
      'if (keys.some((key, index) => globalThis[key] !== before[index])) throw new Error("unexpected globals");',
    ].join('\n')
    const result = runNode([
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      script,
    ], new URL('../../', import.meta.url))
    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0)
  }, integrationTimeout)

  it('正式适配透传 search env、chapter bookurl、content bookurl/index', async () => {
    const target: Record<string, any> = {
      flutter_inappwebview: {
        callHandler: vi.fn().mockResolvedValue(null),
      },
    }
    vi.stubGlobal('window', target)
    const seen: unknown[] = []
    installApp(defineSource({
      ...meta,
      operations: {
        async search(_, input) {
          seen.push(input)
          return []
        },
        async getChapters(_, input) {
          seen.push(input)
          return []
        },
        async getContent(_, input) { return JSON.stringify(input) },
      },
    }))
    expect(await target.search('key', 2, 'unknown-env')).toBe('[]')
    expect(await target.chapter('toc', 'book')).toBe('[]')
    expect(await target.content('chapter', 'book', 7)).toBe('{"chapterId":"chapter","bookUrl":"book","index":7}')
    expect(seen).toEqual([
      { keyword: 'key', page: 2, env: 'unknown-env' },
      { tocUrl: 'toc', bookUrl: 'book' },
    ])
  })

  it('内部模型保留源级帮助和 CookieJar 设置', async () => {
    const atReady: unknown[] = []
    const target: Record<string, any> = {
      flutter_inappwebview: {
        callHandler: vi.fn(async (name, enabled) => {
          if (name === 'CookieJar')
            atReady.push([enabled, await target.gethelp()])
        }),
      },
    }
    vi.stubGlobal('window', target)
    installApp(defineSource({
      ...meta,
      cookieJar: false,
      operations: {
        getHelp: () => '源帮助',
      },
    }))
    expect(await target.gethelp()).toBe('源帮助')
    expect(atReady).toEqual([
      [false, '源帮助'],
    ])
  })

  it('允许读取完整重定向响应，缺失 HTTP 字段时仍报告响应错误', async () => {
    const redirect = {
      data: '',
      statusCode: 302,
      headers: {
        location: ['/next'],
      },
      body: 'AA==',
      method: 'get',
      statusMessage: '',
    }
    const responses = [
      redirect,
      { ...redirect, body: undefined },
      {
        ...redirect,
        headers: { location: '/next' },
      },
    ]
    const callHandler = vi.fn(async (handler: string, ..._args: unknown[]) => handler === 'http'
      ? responses.shift()
      : null)
    const target: Record<string, any> = {
      flutter_inappwebview: { callHandler },
    }
    vi.stubGlobal('window', target)
    installApp(defineSource({
      ...meta,
      operations: {
        async getContent(ctx, { chapterId }) {
          const response = await ctx.http.get(chapterId, { followRedirects: false, throwOnHttpError: false })
          return `${response.headers.location[0]}|${response.bodyBase64}`
        },
      },
    }))
    const url = 'https://example.com/read'
    expect(await target.content(url)).toBe('/next|AA==')
    expect(await target.content(url)).toBe('')
    expect(await target.content(url)).toBe('')
    const logs = callHandler.mock.calls.filter(([handler]) => handler === 'log')
    expect(logs.map(([, diagnostic]) => {
      if (typeof diagnostic !== 'string')
        throw new TypeError('log 需要 JSON 字符串')
      return JSON.parse(diagnostic)
    })).toEqual([
      {
        code: 'response',
        field: 'response.metadata',
        sourceId: 'contract',
        operation: 'content',
        requestId: 2,
      },
      {
        code: 'response',
        field: 'response.metadata',
        sourceId: 'contract',
        operation: 'content',
        requestId: 3,
      },
    ])
  })
})
