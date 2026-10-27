// @vitest-environment node

import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { installApp } from '#src/app/install'
import { defineSource } from '#src/core/source'

const meta = { id: 'contract', name: '契约', url: 'https://example.com' }

afterEach(() => vi.unstubAllGlobals())

describe('源契约与 App 适配', () => {
  it('纯 Node 可导入四源与桥接模块，不创建原生服务或全局函数', () => {
    const script = [
      'const keys = ["window", "http", "flutterBridge", "cache", "cookie", "search"];',
      'const before = keys.map(key => globalThis[key]);',
      'for (const name of ["fqsk", "alicesw", "69xku", "po18x"]) await import("./src/sources/" + name + ".ts");',
      'await import("#src/app/bridge");',
      'if (keys.some((key, index) => globalThis[key] !== before[index])) throw new Error("unexpected globals");',
    ].join('\n')
    expect(() => execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { cwd: new URL('../../', import.meta.url) })).not.toThrow()
  })

  it('正式适配透传 search env、chapter bookurl、content bookurl/index', async () => {
    const target: Record<string, any> = { flutter_inappwebview: { callHandler: vi.fn().mockResolvedValue(null) } }
    vi.stubGlobal('window', target)
    const seen: unknown[][] = []
    installApp(defineSource({
      ...meta,
      operations: {
        async search(_, ...args) {
          seen.push(args)
          return []
        },
        async chapter(_, ...args) {
          seen.push(args)
          return []
        },
        async content(_, ...args) { return JSON.stringify(args) },
      },
    }))
    expect(await target.search('key', 2, 'unknown-env')).toBe('[]')
    expect(await target.chapter('toc', 'book')).toBe('[]')
    expect(await target.content('chapter', 'book', 7)).toBe('["chapter","book",7]')
    expect(seen).toEqual([['key', 2, 'unknown-env'], ['toc', 'book']])
  })

  it('内部模型保留源级帮助和 CookieJar 设置', async () => {
    const atReady: unknown[] = []
    const target: Record<string, any> = {
      flutter_inappwebview: { callHandler: vi.fn(async (name, enabled) => {
        if (name === 'CookieJar')
          atReady.push([enabled, await target.gethelp()])
      }) },
    }
    vi.stubGlobal('window', target)
    installApp(defineSource({ ...meta, cookieJar: false, operations: { gethelp: () => '源帮助' } }))
    expect(await target.gethelp()).toBe('源帮助')
    expect(atReady).toEqual([[false, '源帮助']])
  })
})
