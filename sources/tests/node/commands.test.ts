// @vitest-environment node

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createContext, runInContext } from 'node:vm'
import { Window } from 'happy-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { integrationTimeout, runNode } from '../../../source-kit/tests/node/process'
import { copyTestProject, temporaryDirectories } from '../../../source-kit/tests/node/project'

const projects = temporaryDirectories('qysg-commands-')
const pages: Window[] = []

afterEach(async () => {
  await Promise.all(pages.splice(0).map(page => page.happyDOM.close()))
  projects.cleanup()
})

function sandbox() {
  const project = projects.create()
  copyTestProject(project, [
    'src',
    'package.json',
    'tsconfig.json',
    'qysg.config.ts',
  ])
  rmSync(join(project, 'src'), { recursive: true })
  mkdirSync(join(project, 'src'))
  return project
}

function run(project: string, command: string, args: string[] = []) {
  const result = runNode([
    '--import',
    'tsx',
    '--import',
    './boundary.mjs',
    'node_modules/@oevery/qysg-source-kit/bin/qysg.mjs',
    command,
    ...args,
  ], project)
  return { status: result.status, log: `${result.stdout}${result.stderr}` }
}

describe('迁移后的薄命令入口', { timeout: integrationTimeout }, () => {
  it.each([
    ['GET', false, false],
    ['POST', true, true],
  ] as const)('生成 %s 源并经正式 HTML 调用搜索、发现和登录分支', async (method, login, find) => {
    const project = sandbox()
    writeFileSync(join(project, 'boundary.mjs'), `
import readline from 'node:readline/promises'
import { syncBuiltinESMExports } from 'node:module'
const answers = ${JSON.stringify([
  '示例书源',
  'https://example.com/',
  login ? 'y' : 'n',
  find ? 'y' : 'n',
  method,
])}
readline.createInterface = () => ({ question: async () => {
  if (!answers.length) throw new Error('意外的交互')
  return answers.shift()
}, close() {} })
syncBuiltinESMExports()
globalThis.fetch = async () => { throw new Error('禁止联网') }
`)
    const generated = run(project, 'new', ['demo'])
    expect(generated.status, generated.log).toBe(0)
    expect(existsSync(join(project, 'src/demo.ts'))).toBe(true)
    expect(existsSync(join(project, 'sources'))).toBe(false)
    const built = run(project, 'build')
    expect(built.status, built.log).toBe(0)

    const dom = new Window()
    pages.push(dom)
    const calls = vi.fn(async (handler: string, ..._args: unknown[]) => handler === 'http'
      ? {
          data: '<p>退出登录</p>',
          statusCode: 200,
          headers: {},
          body: '',
          method: method.toLowerCase(),
          statusMessage: '',
        }
      : null)
    const scope: Record<string, any> = {
      document: dom.document,
      Node: dom.Node,
      URL,
      console,
      setTimeout,
      clearTimeout,
      flutter_inappwebview: { callHandler: calls },
    }
    scope.window = scope
    const html = readFileSync(join(project, 'dist/html/demo.html'), 'utf8')
    runInContext(html.split('<script>')[1].split('</script>')[0], createContext(scope))
    expect(await scope.search('sample', 1)).toBe('[]')
    // 空数组也是模板兜底值，必须同时证明请求和页面解析确实发生、没有吞掉异常。
    expect(JSON.parse(calls.mock.calls.find(([name]) => name === 'log')![1] as string)).toMatchObject({ code: 'parse', field: 'implementation.todo' })
    expect(calls.mock.calls).toContainEqual(['text', 0, '<p>退出登录</p>'])
    expect(calls.mock.calls.find(([name]) => name === 'http')?.slice(0, 4)).toEqual([
      'http',
      method.toLowerCase(),
      method === 'POST'
        ? 'https://example.com/search'
        : 'https://example.com/search?q=sample&page=1',
      method === 'POST'
        ? 'keyword=sample'
        : '',
    ])
    if (find) {
      expect(JSON.parse(await scope.getfinds())).toHaveLength(3)
      expect(await scope.find('https://example.com/list/{{page}}/', 2)).toBe('[]')
    }
    else {
      expect(scope.getfinds).toBeUndefined()
      expect(scope.find).toBeUndefined()
    }
    if (login) {
      calls.mockClear()
      expect(await scope.getloginurl()).toBe('')
      expect(await scope.login()).toBe(false)
      expect(calls.mock.calls.filter(([name]) => name === 'log').map(([, diagnostic]) => JSON.parse(diagnostic as string))).toEqual([
        expect.objectContaining({ operation: 'getloginurl', field: 'implementation.todo' }),
        expect.objectContaining({ operation: 'login', field: 'implementation.todo' }),
      ])
      expect(calls.mock.calls.some(([name]) => name === 'http' || name === 'cookie.get')).toBe(false)
    }
    else {
      expect(scope.getloginurl).toBeUndefined()
      expect(scope.login).toBeUndefined()
    }
    const before = readFileSync(join(project, 'src/demo.ts'), 'utf8')
    const duplicate = run(project, 'new', ['demo'])
    expect(duplicate.status).not.toBe(0)
    expect(duplicate.log).toContain('已存在')
    expect(readFileSync(join(project, 'src/demo.ts'), 'utf8')).toBe(before)
  })

  const validSeeds = `export default {
    search: { keyword: '中文', page: 2 },
    getBook: { bookUrl: 'https://example.com/book/1' },
    getChapters: { tocUrl: 'https://example.com/toc/1' },
    getContent: { chapterId: 'https://example.com/read/1' },
    browse: { url: 'https://example.com/list/{{page}}', page: 1 },
}`
  function recordingProject(seeds: string | undefined) {
    const project = sandbox()
    mkdirSync(join(project, 'tests/seeds'), { recursive: true })
    if (seeds !== undefined)
      writeFileSync(join(project, 'tests/seeds/demo.ts'), seeds)
    writeFileSync(join(project, 'src/demo.ts'), `
import { defineSource } from '@oevery/qysg-source-kit'
export default defineSource({
  id: 'demo', name: '示例', url: 'https://example.com',
  operations: {
    async search(ctx, { keyword: key, page }) { await ctx.http.post('https://example.com/search?page=' + page, { body: 'keyword=' + encodeURIComponent(key) }); return [] },
    async getBook(ctx, { bookUrl: url }) { const page = await ctx.fetchPage(url); return { bookUrl: url, name: page.text(), author: '', kind: '', coverUrl: '', intro: '', tocUrl: url, wordCount: '', type: '0', latestChapterTitle: '' } },
    async getChapters(ctx, { tocUrl: url }) { await ctx.fetchPage(url); return [] },
    async getContent(ctx, { chapterId: url }) { return (await ctx.http.get(url)).text },
    async browse(ctx, { url, page }) { await ctx.fetchPage(url.replace('{{page}}', String(page))); return [] },
  },
})
`)
    writeFileSync(join(project, 'boundary.mjs'), `
import { writeFileSync } from 'node:fs'
const calls = []
globalThis.fetch = async (url, options) => {
  calls.push({ url, method: options.method, body: options.body })
  return new Response('<p>已录制 ' + url + '</p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}
process.on('exit', () => writeFileSync('requests.json', JSON.stringify(calls)))
`)
    return project
  }

  it('联网检查仅用列表种子，沿返回的书籍、目录和可读章节逐步执行', () => {
    const project = recordingProject(validSeeds)
    writeFileSync(join(project, 'src/demo.ts'), `
export default {
  id: 'demo', name: '示例', url: 'https://example.com',
  operations: {
    async search(ctx, { keyword, page }) {
      await ctx.http('https://example.com/search/' + keyword + '/' + page)
      return [{ bookUrl: 'book', name: '示例' }]
    },
    async getBook(ctx, { bookUrl }) {
      return { bookUrl, name: '示例', tocUrl: bookUrl + '/toc' }
    },
    async getChapters(ctx, { tocUrl, bookUrl }) {
      return [
        { name: '分卷', index: 0, isVolume: true },
        { name: '正文', index: 1, chapterId: tocUrl + '/' + bookUrl },
        { name: '锁定', index: 2, chapterId: 'locked', isVip: true },
      ]
    },
    async getContent(ctx, { chapterId, index }) {
      return (await ctx.http('https://example.com/' + chapterId + '/' + index)).text
    },
  },
}`)
    const args = [
      'check',
      'demo',
      '--network',
      '--chapter',
      'last',
    ]
    const result = run(project, 'source', args)
    expect(result.status, result.log).toBe(0)
    expect(JSON.parse(result.log).status).toBe('passed')
    expect(JSON.parse(readFileSync(join(project, 'requests.json'), 'utf8')).map((item: { url: string }) => item.url))
      .toEqual(['https://example.com/search/中文/2', 'https://example.com/book/toc/book/1'])
    writeFileSync(join(project, 'boundary.mjs'), 'globalThis.fetch = async () => new Response(\'稍后再试\', { status: 503 })')
    const unavailable = run(project, 'source', args)
    expect(unavailable.status).toBe(1)
    expect(JSON.parse(unavailable.log)).toMatchObject({ mode: 'network', status: 'inconclusive' })
  })

  it('批量录制跳过未配置的源并写入各操作响应', () => {
    const project = recordingProject(validSeeds)
    mkdirSync(join(project, 'src/demo'))
    renameSync(join(project, 'src/demo.ts'), join(project, 'src/demo/index.ts'))
    writeFileSync(join(project, 'src/optional.ts'), `export default { id: 'optional', name: '未配置种子', url: 'https://example.com', operations: {} }`)
    const result = run(project, 'record')
    expect(result.status, result.log).toBe(0)
    const calls = JSON.parse(readFileSync(join(project, 'requests.json'), 'utf8'))
    expect(calls).toEqual([
      { url: 'https://example.com/search?page=2', method: 'POST', body: 'keyword=%E4%B8%AD%E6%96%87' },
      { url: 'https://example.com/book/1', method: 'GET' },
      { url: 'https://example.com/toc/1', method: 'GET' },
      { url: 'https://example.com/read/1', method: 'GET' },
      { url: 'https://example.com/list/1', method: 'GET' },
    ])
    const records = JSON.parse(result.log).records
    expect(records).toHaveLength(5)
    for (const [index, record] of records.entries())
      expect(readFileSync(join(record.path, 'response-1.html'), 'utf8')).toBe(`<p>已录制 ${calls[index].url}</p>`)
  })

  it.each([
    [
      '旧操作名',
      validSeeds.replace('getBook:', 'info:'),
      { field: 'testSeeds.info', replacement: 'testSeeds.getBook' },
    ],
    [
      '旧参数名',
      validSeeds.replace('getBook: { bookUrl:', 'getBook: { url:'),
      { field: 'testSeeds.getBook.bookUrl' },
    ],
    [
      '语法错误',
      'export default {',
      { field: 'testSeeds.file', sourceId: 'demo', replacement: 'tests/seeds/demo.ts' },
    ],
    [
      '文件缺失',
      undefined,
      { field: 'testSeeds.file', sourceId: 'demo', replacement: 'tests/seeds/demo.ts' },
    ],
  ] as const)('明确指定源时，种子%s报告诊断且无请求或产物', (_, seeds, diagnostic) => {
    const project = recordingProject(seeds)
    const invalidOutput = join(project, 'invalid-recordings')
    const invalid = run(project, 'record', ['demo', '--outdir', invalidOutput])
    expect(invalid.status, invalid.log).toBe(1)
    expect(JSON.parse(invalid.log.split('\n')[0])).toMatchObject({
      diagnostic: { code: 'operation', ...diagnostic },
    })
    expect(JSON.parse(readFileSync(join(project, 'requests.json'), 'utf8'))).toEqual([])
    expect(existsSync(invalidOutput)).toBe(false)
  })

  it('缺失或非法 ID 非零退出，导入服务不创建交互或网络 I/O', () => {
    const project = sandbox()
    writeFileSync(join(project, 'boundary.mjs'), `
import readline from 'node:readline/promises'
import { syncBuiltinESMExports } from 'node:module'
readline.createInterface = () => { throw new Error('不应创建交互') }
syncBuiltinESMExports()
globalThis.fetch = async () => { throw new Error('不应联网') }
`)
    const imported = runNode([
      '--import',
      'tsx',
      '--import',
      './boundary.mjs',
      '--input-type=module',
      '-e',
      'await import(\'@oevery/qysg-source-kit/cli\')',
    ], project)
    expect(imported.status, imported.stderr).toBe(0)
    for (const args of [
      [],
      ['../escape'],
    ]) {
      const invalid = run(project, 'new', args)
      expect(invalid.status).not.toBe(0)
      expect(invalid.log).toMatch(/用法|只能包含/)
    }
    expect(existsSync(join(project, 'tests'))).toBe(false)
  })
})
