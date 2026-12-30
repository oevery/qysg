// @vitest-environment node

import type { VerifyReport } from '../../../source-kit/tests/node/process'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runSource } from '@oevery/qysg-source-kit/testing'
import { build } from 'esbuild'
import { Window } from 'happy-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { createRuntime } from '../../../source-kit/src/core/runtime'
import { parseCli } from '../../../source-kit/src/node/cli-options'
import { loadProjectConfig } from '../../../source-kit/src/node/config'
import { inspectHtml } from '../../../source-kit/src/node/html'
import { generateTemplate } from '../../../source-kit/src/node/new'
import { summarizeSourceTests } from '../../../source-kit/src/node/verify'
import { integrationTimeout, processTimeout, runCli as run, runVerify } from '../../../source-kit/tests/node/process'
import { copyTestProject, temporaryDirectories } from '../../../source-kit/tests/node/project'
import { exchange } from '../sources/scenarios'

const projects = temporaryDirectories('qysg-authoring-')
afterEach(() => projects.cleanup())

function sandbox() {
  const project = projects.create()
  copyTestProject(project, ['package.json', 'tsconfig.json', 'qysg.config.ts'])
  mkdirSync(join(project, 'src'))
  return project
}

function contentSandbox(operations = 'async getContent(ctx, { chapterId: url }) { return (await ctx.fetchPage(url)).text() }') {
  const project = sandbox()
  const sourceFile = join(project, 'src/demo.ts')
  writeFileSync(sourceFile, `import { defineSource } from '@oevery/qysg-source-kit'
export default defineSource({ id: 'demo', name: '正文测试源', url: 'https://example.com', enabledFind: false, operations: { ${operations} } })
`)
  const file = join(project, 'content.scenario.json')
  writeFileSync(file, JSON.stringify({
    version: 1,
    sourceId: 'demo',
    operation: 'content',
    args: ['https://example.com/read'],
    provenance: 'synthetic',
    exchanges: [
      exchange('get', 'https://example.com/read', '<p>独立确认的正文。</p>'),
    ],
  }))
  const testFile = join(project, 'tests/sources/demo.test.ts')
  mkdirSync(join(project, 'tests/sources'), { recursive: true })
  writeFileSync(testFile, `// @vitest-environment node
import { expect, it } from 'vitest'
import { loadScenario, replaySource } from '@oevery/qysg-source-kit/testing'
import source from '../../src/demo'
it('正文符合独立预期', async () => {
  const scenario = loadScenario(${JSON.stringify(file)})
  const result = await replaySource(source, scenario)
  expect(result.status).toBe('success')
  expect(result.data).toBe('独立确认的正文。')
})
`)
  return {
    project,
    sourceFile,
    testFile,
    verify: ['demo', '--scenario', file],
  }
}

async function loadTemplate(project: string, content: string, name: string) {
  const sourceFile = join(project, 'src/demo.ts')
  writeFileSync(sourceFile, content)
  const bundled = await build({
    entryPoints: [sourceFile],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
  })
  const file = join(project, `${name}.mjs`)
  writeFileSync(file, bundled.outputFiles[0].text)
  return (await import(pathToFileURL(file).href)).default
}

const matrix = (['GET', 'POST'] as const).flatMap(method => [false, true].flatMap(find => [false, true].map(login => ({ method, find, login }))))
describe('非交互生成与源开发流程', { timeout: integrationTimeout }, () => {
  it('生成示例保留未完成保护，完成后检查详情必填并实际映射发现书单', async () => {
    const project = sandbox()
    const template = generateTemplate({
      id: 'demo',
      name: '示例',
      baseUrl: 'https://example.com',
      searchMethod: 'GET',
      hasFind: true,
      hasLogin: true,
    })
    const pending = await loadTemplate(project, template, 'pending')
    const completed = await loadTemplate(project, template.replace(/^ +ctx\.require\(false, 'implementation\.todo'\)\n/gm, ''), 'completed')
    const dom = new Window()
    let html = '<h1 class="title">书名</h1><div class="toc"><a href="/toc">目录</a></div>'
    const requests: string[] = []
    const services = {
      document: dom.document as unknown as Document,
      transport: {
        async request(method: string, url: string) {
          requests.push(url)
          return {
            data: html,
            method,
            statusCode: 200,
            headers: {},
            body: '',
            statusMessage: '',
          }
        },
      },
    }
    try {
      const pendingRuntime = createRuntime(pending, services)
      await expect(pendingRuntime.execute('getBook', { bookUrl: 'https://example.com/book' })).rejects.toMatchObject({
        context: { field: 'implementation.todo' },
      })
      await expect(pendingRuntime.execute('browse', { url: 'https://example.com/list/{{page}}', page: 2 })).rejects.toMatchObject({
        context: { field: 'implementation.todo' },
      })
      const runtime = createRuntime(completed, services)
      expect(await runtime.execute('getBook', { bookUrl: 'https://example.com/book' })).toMatchObject({ name: '书名', tocUrl: 'https://example.com/toc' })
      html = '<div class="toc"><a href="/toc">目录</a></div>'
      await expect(runtime.execute('getBook', { bookUrl: 'https://example.com/book' })).rejects.toMatchObject({
        code: 'parse',
        context: { field: 'book.name' },
      })
      html = '<h1 class="title">书名</h1>'
      await expect(runtime.execute('getBook', { bookUrl: '' })).rejects.toMatchObject({
        code: 'parse',
        context: { field: 'book.bookUrl' },
      })
      expect(await runtime.execute('getBook', { bookUrl: 'https://example.com/book' })).toMatchObject({ tocUrl: 'https://example.com/book' })
      html = '<a href="/new">更新</a><main class="chapters"><a href="/1">第一章</a></main>'
      expect(await runtime.execute('getChapters', { tocUrl: 'https://example.com/toc' })).toMatchObject([
        { name: '第一章', chapterId: 'https://example.com/1', index: 0 },
      ])
      html = '<main class="books"><div class="book"><a href="/book/1">一本书</a></div></main>'
      expect(await runtime.execute('browse', { url: 'https://example.com/list/{{page}}', page: 2 })).toEqual([
        {
          bookUrl: 'https://example.com/book/1',
          name: '一本书',
          tocUrl: 'https://example.com/book/1',
          author: '',
          kind: '',
          coverUrl: '',
          intro: '',
          wordCount: '',
          type: '0',
          latestChapterTitle: '',
        },
      ])
      expect(requests.at(-1)).toBe('https://example.com/list/2')
      html = '<main class="books"></main>'
      expect(await runtime.execute('browse', { url: 'https://example.com/list/{{page}}', page: 2 })).toEqual([])
      html = '<div></div>'
      await expect(runtime.execute('browse', { url: 'https://example.com/list/{{page}}', page: 2 })).rejects.toMatchObject({
        context: { field: 'find.list' },
      })
      html = '<main class="books"><div class="book"><a>缺地址</a></div></main>'
      await expect(runtime.execute('browse', { url: 'https://example.com/list/{{page}}', page: 2 })).rejects.toMatchObject({
        context: { field: 'find.book' },
      })
    }
    finally {
      await dom.happyDOM.close()
    }
  })

  it('命令行按指定能力预览和写入相同的模板', () => {
    const project = sandbox()
    const args = [
      'new',
      'demo',
      '--name',
      '示例',
      '--url',
      'https://example.com',
      '--method',
      'POST',
      '--no-find',
      '--login',
    ]
    const output = join(project, 'not-created')
    const preview = run(project, [
      ...args,
      '--preview',
      '--outdir',
      output,
    ])
    expect(preview.exit).toBe(0)
    expect(existsSync(output)).toBe(false)
    expect(existsSync(join(project, 'src/demo.ts'))).toBe(false)
    const created = run(project, args)
    expect(created.exit).toBe(0)
    expect(created.stderr).toBe('')
    expect(readFileSync(created.report.path, 'utf8')).toBe(preview.report.content)
    expect(preview.report.content).toMatch(/method: 'POST'/)
  })

  it.each(matrix)('$method find=$find login=$login：骨架实现对应能力和搜索请求', async ({ method, find, login }) => {
    const name = '示例 "书源" \\ 路径'
    const template = generateTemplate({
      id: 'demo',
      name,
      baseUrl: 'https://example.com',
      searchMethod: method,
      hasFind: find,
      hasLogin: login,
    })
    const source = await loadTemplate(sandbox(), template, 'generated')
    expect(source.name).toBe(name)
    expect(source.enabledFind).toBe(find)
    expect(source.enabledLogin).toBe(login)
    expect(typeof source.operations.browse).toBe(find ? 'function' : 'undefined')
    expect(typeof source.operations.login).toBe(login ? 'function' : 'undefined')
    const requests: unknown[][] = []
    const page = method === 'GET'
      ? 2
      : 1
    const result = await runSource(source, 'search', { keyword: 'A&B', page }, {
      transport: {
        async request(...args) {
          requests.push(args)
          return {
            data: '<p>已有页面</p>',
            method: method.toLowerCase(),
            statusCode: 200,
            headers: {},
            body: '',
            statusMessage: '',
          }
        },
      },
    })
    expect(result.diagnostic).toMatchObject({ code: 'parse', field: 'implementation.todo' })
    expect(requests[0].slice(0, 2)).toEqual([
      method.toLowerCase(),
      method === 'GET'
        ? 'https://example.com/search?q=A%26B&page=2'
        : 'https://example.com/search',
    ])
    if (method === 'POST') {
      expect(requests[0][2]).toMatchObject({ body: 'keyword=A%26B', contentType: 'application/x-www-form-urlencoded' })
      const next = await runSource(source, 'search', { keyword: 'A&B', page: 2 })
      expect(next).toMatchObject({ data: [], requests: [] })
    }
  })

  it('已有文件和大小写冲突均拒绝覆盖，原文件不变', () => {
    const project = sandbox()
    const options = [
      '--name',
      '示例',
      '--url',
      'https://example.com',
    ]
    const created = run(project, ['new', 'demo', ...options])
    expect(created.exit).toBe(0)
    const before = readFileSync(created.report.path, 'utf8')
    const duplicate = run(project, ['new', 'demo', ...options])
    expect(duplicate.exit).toBe(1)
    expect(duplicate.report.diagnostic.field).toBe('source.exists')
    expect(readFileSync(created.report.path, 'utf8')).toBe(before)

    const entry = join(project, 'src/demo/index.ts')
    mkdirSync(join(project, 'src/demo'))
    renameSync(created.report.path, entry)
    const conflict = run(project, ['new', 'DEMO', ...options])
    expect(conflict.exit).toBe(1)
    expect(conflict.report.diagnostic.field).toBe('source.exists')
    expect(readFileSync(entry, 'utf8')).toBe(before)
    expect(existsSync(join(project, 'src/DEMO.ts'))).toBe(false)
  })

  it.each([
    {
      input: { id: 'all' },
      field: 'source.id',
    },
    {
      input: { name: ' ' },
      field: 'source.name',
    },
    {
      input: { baseUrl: 'invalid' },
      field: 'source.url',
    },
  ])('生成模板拒绝无效的 $field', ({ input, field }) => {
    expect(() => generateTemplate({
      id: 'demo',
      name: '示例',
      baseUrl: 'https://example.com',
      searchMethod: 'GET',
      hasFind: false,
      hasLogin: false,
      ...input,
    }))
      .toThrowError(expect.objectContaining({ field }))
  })

  it.each([
    {
      reason: '未知请求方法',
      args: [
        'new',
        'demo',
        '--name',
        '示例',
        '--url',
        'https://example.com',
        '--method',
        'OTHER',
      ],
      field: 'source.method',
      diagnostic: { reason: 'invalid-value' },
    },
    {
      reason: '冲突的发现页选项',
      args: [
        'new',
        'demo',
        '--name',
        '示例',
        '--url',
        'https://example.com',
        '--find',
        '--no-find',
      ],
      field: 'cli.option',
      diagnostic: { reason: 'conflicting-options', option: 'find' },
    },
    {
      reason: 'verify 不支持的联网选项',
      args: ['verify', 'demo', '--network'],
      field: 'cli.option',
      diagnostic: { reason: 'unsupported-option', option: 'network' },
    },
    {
      reason: 'replay 不支持的联网选项',
      args: ['replay', 'case.json', '--network'],
      field: 'cli.option',
      diagnostic: { reason: 'unsupported-option', option: 'network' },
    },
    {
      reason: '旧 replay 位置参数',
      args: ['replay', 'demo', 'content', '[]'],
      field: 'cli.input',
      diagnostic: { reason: 'unexpected-argument' },
    },
    {
      reason: '为零的请求时限',
      args: [
        'run',
        'demo',
        'getBook',
        '{}',
        '--request-ms',
        '0',
      ],
      field: 'cli.option',
      diagnostic: { reason: 'invalid-value', option: 'request-ms' },
    },
    {
      reason: '未知选项及其值',
      args: ['verify', 'demo', '--secret-option=private-value'],
      field: 'cli.option',
      diagnostic: { reason: 'unknown-option' },
    },
    {
      reason: '录制缺少输出位置',
      args: ['record', 'demo', 'getHelp'],
      field: 'cli.option',
      diagnostic: { reason: 'missing-option', option: 'outdir' },
    },
    {
      reason: '输入不是 JSON',
      args: [
        'run',
        'demo',
        'getContent',
        'private-value',
      ],
      field: 'operation.input',
      diagnostic: { reason: 'invalid-json' },
    },
  ])('命令行拒绝$reason', ({ args, field, diagnostic }) => {
    const result = run(sandbox(), args)
    expect(result.exit).toBe(1)
    expect(result.report).toMatchObject({
      status: 'failed',
      diagnostic: { field, ...diagnostic },
    })
    expect(result.stderr).not.toBe('')
    expect(JSON.stringify(result)).not.toMatch(/secret-option|private-value/)
  })

  it.each([
    {
      args: [
        'run',
        'demo',
        'getHelp',
        '--outdir',
        'tmp',
      ],
      option: 'record',
      reason: 'missing-option',
    },
    {
      args: ['run', 'demo', 'getHelp', '--record'],
      option: 'outdir',
      reason: 'missing-option',
    },
    {
      args: [
        'import',
        'file',
        '--format',
        'evidence',
        '--charset',
        'utf8',
      ],
      option: 'charset',
      reason: 'conflicting-options',
    },
    {
      args: [
        'new',
        'demo',
        '--name',
        '示例',
        '--url',
        'https://example.org',
        '--login',
        '--no-login',
      ],
      option: 'login',
      reason: 'conflicting-options',
    },
    {
      args: ['verify', 'demo', '--request-ms'],
      option: 'request-ms',
      reason: 'missing-value',
    },
  ])('参数冲突或缺值定位到 $option', ({ args, option, reason }) => {
    expect(() => parseCli(args, false)).toThrow(expect.objectContaining({ field: 'cli.option', option, reason }))
  })

  it('source help 列出场景回放和具名操作字段', () => {
    const result = run(sandbox(), ['help'])
    expect(result.exit).toBe(0)
    const { commands } = result.report
    expect(commands.verify.usage).toContain('source verify')
    expect(commands.replay.options).toMatchObject({ 'details': 'boolean', 'profile': 'boolean', 'request-ms': 'number' })
    expect(commands.replay.options).not.toHaveProperty('network')
    expect(commands.htmlContent.usage).toContain('html content')
    const replay = run(sandbox(), ['replay', '--help'])
    expect(replay.exit).toBe(0)
    expect(replay.report).toEqual({
      version: 1,
      status: 'help',
      command: 'replay',
      ...commands.replay,
    })
    const query = run(sandbox(), ['query', '--help'], { command: 'html' })
    expect(query.report).toMatchObject({
      required: ['selector'],
      options: { within: 'string', limit: 'number' },
    })
    expect(result.report.operations.getContent).toEqual(['chapterId', 'bookUrl?', 'index?'])
    expect(result.report.operations.getDiscoveryEntries).toEqual([])
  })

  describe('离线 HTML', () => {
    const page = '<main><a href="private">私密正文</a><p class="noise">水印<span style="display:none">嵌套</span></p><p class="ad">广告</p><script>脚本</script></main>'
    const exclude = '.noise, [style*="display:none"]'

    it('查询摘要隐藏属性值并过滤脚本', async () => {
      const summary = await inspectHtml('query', page, { selector: 'a', attr: 'href' })
      expect(summary).toMatchObject({
        version: 1,
        status: 'success',
        count: 1,
        nonEmpty: 1,
      })
      expect(JSON.stringify(summary)).not.toContain('private')
      expect(await inspectHtml('query', page, { selector: 'script' })).toMatchObject({ status: 'empty', count: 0 })
    })

    it.each([
      ['empty-after-filter', '<main><span class="noise">水印</span></main>'],
      ['page-notice', '<h1>请完成验证</h1><main>冒充正文</main>'],
    ])('正文解析失败给出 %s', async (reason, html) => {
      expect(await inspectHtml('content', html, {
        selector: 'main',
        content: { exclude },
      })).toMatchObject({
        status: 'failed',
        diagnostic: { code: 'parse', field: 'content.text', reason },
      })
    })

    function htmlCli(args: string[]) {
      const project = sandbox()
      writeFileSync(join(project, 'article.html'), page)
      return run(project, args, { command: 'html' })
    }

    it('在首个容器内统计全部条目，只展示限量详情', async () => {
      const project = sandbox()
      writeFileSync(join(project, 'list.html'), '<ul><li>A</li><li>B</li><li></li></ul><ul><li>C</li></ul>')
      const args = [
        'query',
        'list.html',
        '--within',
        'ul',
        '--selector',
        'li',
        '--details',
        '--limit',
      ]
      const query = run(project, [...args, '1'], { command: 'html' })
      expect(query.report).toMatchObject({
        count: 3,
        nonEmpty: 2,
        data: ['A'],
        truncated: true,
      })
      expect(run(project, [...args, '0'], { command: 'html' }).report.diagnostic.field).toBe('html.limit')
      expect(await inspectHtml('query', page, { within: 'aside', selector: 'a' })).toMatchObject({ status: 'empty' })
    })

    it('命令行按需输出查询和正文详情，正文解释默认只输出摘要', () => {
      const query = htmlCli([
        'query',
        'article.html',
        '--selector',
        'a',
        '--attr',
        'href',
        '--details',
      ])
      expect(query.exit).toBe(0)
      expect(query.report.data).toEqual(['private'])
      const content = [
        'content',
        'article.html',
        '--selector',
        'main',
        '--exclude',
        exclude,
        '--explain',
        '--json',
      ]
      const result = htmlCli(content)
      expect(result.exit).toBe(0)
      expect(result.report).toMatchObject({
        status: 'success',
        length: 4,
        explain: { excluded: 2, skipped: 1, clones: 0 },
      })
      expect(JSON.stringify(result.report)).not.toContain('私密正文')
      const details = htmlCli([...content, '--details'])
      expect(details.exit).toBe(0)
      expect(details.report).toMatchObject({ status: 'success', data: '私密正文' })
    })

    it('命令行找不到正文容器时以失败码退出并输出原因', () => {
      const failure = htmlCli([
        'content',
        'article.html',
        '--selector',
        'section',
      ])
      expect(failure.exit).toBe(1)
      expect(failure.report.diagnostic).toEqual({ code: 'parse', field: 'content.text', reason: 'container-missing' })
    })

    it('命令行定位缺失或非法的选择器', () => {
      expect(htmlCli(['query', 'article.html']).report.diagnostic.field).toBe('html.selector')
      expect(htmlCli([
        'content',
        'article.html',
        '--selector',
        '[',
      ]).report.diagnostic.field).toBe('html.selector')
      expect(htmlCli([
        'content',
        'article.html',
        '--selector',
        'main',
        '--exclude',
        '[',
      ]).report.diagnostic.field).toBe('html.exclude')
    })

    it('命令行报告文件读取错误并拒绝联网参数', () => {
      expect(htmlCli([
        'query',
        'missing.html',
        '--selector',
        'p',
      ]).report.diagnostic).toEqual({ code: 'io', field: 'html.file' })
      expect(htmlCli([
        'query',
        'article.html',
        '--selector',
        'a',
        '--network',
      ]).exit).toBe(1)
    })
  })

  it('同一份配置使 replay、单次 record、verify 回放和生成的 App 请求使用相同的 UA', () => {
    const { project, verify, testFile } = contentSandbox(`async getContent(ctx, { chapterId, bookUrl, index }) {
      if (bookUrl !== undefined || index !== 0) throw new Error('错误的具名输入')
      const page = await ctx.fetchPage(chapterId)
      await ctx.http.get(chapterId + '/override', { headers: { 'user-agent': 'Explicit UA' } })
      return page.text()
    }`)
    const file = verify.at(-1)!
    const url = 'https://example.com/read'
    const scenario = JSON.parse(readFileSync(file, 'utf8'))
    scenario.args = [url, null, 0]
    scenario.exchanges = [
      exchange('get', url, '<p>独立确认的正文。</p>', {
        headers: { 'User-Agent': 'Project UA' },
      }),
      exchange('get', `${url}/override`, '<p>显式 UA</p>', {
        headers: { 'User-Agent': 'Explicit UA' },
      }),
    ]
    writeFileSync(file, JSON.stringify(scenario))
    writeFileSync(join(project, 'qysg.config.ts'), `import { defineConfig } from '@oevery/qysg-source-kit'
export default defineConfig({ baseUrl: 'https://reader.example/subscriptions/', defaultUserAgent: 'Project UA', sourceDefaults: { author: '项目作者', enabledFind: true } })
`)
    writeFileSync(testFile, readFileSync(testFile, 'utf8').replace('replaySource(source, scenario)', 'replaySource(source, scenario, { defaultUA: \'Project UA\' })'))
    const record = run(project, [
      'record',
      'demo',
      'getContent',
      JSON.stringify({ chapterId: url, index: 0 }),
      '--scenario',
      file,
      '--outdir',
      join(project, 'recorded'),
    ])
    expect(record.exit, record.stderr).toBe(0)
    const fromRecord = join(record.report.path, 'scenario.json')
    expect(JSON.parse(readFileSync(fromRecord, 'utf8')).args).toEqual([url, null, 0])
    const replay = run(project, ['replay', fromRecord, '--details'])
    expect(replay.exit, replay.stderr).toBe(0)
    expect(replay.report).toMatchObject({ status: 'success', responseCount: 2, data: '独立确认的正文。' })
    expect(replay.report).not.toHaveProperty('profile')
    const profiled = run(project, ['replay', fromRecord, '--profile'])
    expect(profiled.report.profile).toMatchObject({
      http: { requests: 2, peak: 1 },
      dom: { parses: 1 },
    })
    expect(JSON.stringify(profiled.report)).not.toContain('独立确认')
    const verified = runVerify(project, [...verify, '--profile'])
    expect(verified.exit, JSON.stringify(verified.report)).toBe(0)
    expect(verified.report.runs[0].profile).toMatchObject({
      http: { requests: 2 },
      dom: { parses: 1 },
    })
    expect(verified.report.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'replay:content', status: 'passed' }),
      expect.objectContaining({ name: 'app', status: 'passed' }),
    ]))
  })

  it('命令行拒绝旧命名导出并报告配置字段', () => {
    const project = sandbox()
    writeFileSync(join(project, 'qysg.config.ts'), 'export const BASE_URL = "https://reader.example"')
    const result = run(project, ['run', 'demo', 'getHelp'])
    expect(result.exit).toBe(1)
    expect(result.report.diagnostic).toMatchObject({ code: 'operation', field: 'config.default' })
  })

  it.each([
    ['export default { baseUrl: "https://reader.example", sourceDefaults: { id: "unsafe" } }', 'config.sourceDefaults.id'],
    ['export default { baseUrl: "https://reader.example", sourceDefaults: [] }', 'config.sourceDefaults'],
    ['export default { baseUrl: "https://reader.example", sourceDefaults: { scripts: [1] } }', 'config.sourceDefaults.scripts'],
    ['export default { baseUrl: "not a URL" }', 'config.baseUrl'],
  ])('配置 %s 校验定位到 %s', async (config, field) => {
    const project = sandbox()
    writeFileSync(join(project, 'qysg.config.ts'), config)
    await expect(loadProjectConfig(undefined, project)).rejects.toMatchObject({ field })
  })

  it('兼容入口 new 可以创建书源', () => {
    const created = run(sandbox(), [
      'demo',
      '--name',
      '兼容入口',
      '--url',
      'https://example.com',
      '--find',
      '--no-login',
    ], { command: 'new' })
    expect(created.exit).toBe(0)
    expect(created.report.status).toBe('created')
    expect(readFileSync(created.report.path, 'utf8')).toBe(generateTemplate({
      id: 'demo',
      name: '兼容入口',
      baseUrl: 'https://example.com',
      searchMethod: 'GET',
      hasFind: true,
      hasLogin: false,
    }))
  })

  it('source import 将已知采集信息写入样本清单', () => {
    const project = sandbox()
    const page = join(project, 'external.html')
    writeFileSync(page, '<h1>已有页面</h1>')
    const imported = run(project, [
      'import',
      page,
      '--outdir',
      join(project, 'imports'),
      '--source-id',
      'unregistered',
      '--url',
      'https://example.com/book/1',
      '--status',
      '200',
      '--charset',
      'utf-8',
      '--captured-at',
      '2026-01-01T00:00:00Z',
    ])
    expect(imported.exit).toBe(0)
    expect(JSON.parse(readFileSync(join(imported.report.path, 'sample.json'), 'utf8'))).toMatchObject({
      sourceId: 'unregistered',
      statusCode: 200,
      charset: 'utf-8',
      capturedAt: '2026-01-01T00:00:00Z',
      request: null,
    })
  })

  it('从外部页面导入到新源验证，再以同一冻结场景定位编码和字段缺陷', () => {
    const project = sandbox()
    // 明确合成的外部保存页面与独立预期；不冒充真实新站点采集。
    const html = '<h1>独立样本书</h1><p class="author">样本作者</p><a class="chapter" href="/read/1">第一章</a><div class="body">独立确认的第一段。</div>'
    const page = join(project, 'outside.html')
    writeFileSync(page, html)
    const imported = run(project, [
      'import',
      page,
      '--outdir',
      join(project, 'imports'),
    ])
    expect(imported.exit).toBe(0)
    expect(existsSync(join(project, 'src/demo.ts'))).toBe(false)
    expect(JSON.parse(readFileSync(join(imported.report.path, 'sample.json'), 'utf8'))).toMatchObject({ sourceId: null, request: null, capturedAt: null })
    const created = run(project, [
      'new',
      'demo',
      '--name',
      '样本源',
      '--url',
      'https://example.com',
      '--no-find',
    ])
    expect(created.exit).toBe(0)
    const cases = [
      {
        operation: 'search',
        args: ['A&B', 1],
        url: 'https://example.com/search?q=A%26B&page=1',
      },
      {
        operation: 'info',
        args: ['https://example.com/book/1'],
        url: 'https://example.com/book/1',
      },
      {
        operation: 'chapter',
        args: ['https://example.com/toc/1'],
        url: 'https://example.com/toc/1',
      },
      {
        operation: 'content',
        args: ['https://example.com/read/1'],
        url: 'https://example.com/read/1',
      },
    ]
    const files = cases.map(({ operation, args, url }) => {
      const file = join(imported.report.path, `${operation}.scenario.json`)
      const entry = exchange('get', url, html)
      writeFileSync(file, JSON.stringify({
        version: 1,
        sourceId: 'demo',
        operation,
        args,
        provenance: 'synthetic',
        exchanges: [
          {
            ...entry,
            response: { ...entry.response, data: undefined, file: 'response.html' },
          },
        ],
      }))
      return file
    })
    const input = [
      'run',
      'demo',
      'search',
      '{"keyword":"A&B","page":1}',
      '--scenario',
      files[0],
      '--record',
      '--outdir',
      join(project, 'candidates'),
    ]
    const todo = run(project, input)
    expect(todo.exit).toBe(1)
    expect(todo.report.diagnostic.field).toBe('implementation.todo')
    expect(readFileSync(join(todo.report.path, 'response-1.html'), 'utf8')).toBe(html)
    const implementation = `import type { SourceContext } from '@oevery/qysg-source-kit'
import type { Q } from '@oevery/qysg-source-kit'
import { defineSource, resolveUrl } from '@oevery/qysg-source-kit'
function book(ctx: SourceContext, page: Q) {
  const name = page.find('h1').text()
  ctx.require(name, 'book.name')
  return { bookUrl: 'https://example.com/book/1', name, author: page.find('.author').text(), kind: '', coverUrl: '', intro: '', tocUrl: 'https://example.com/toc/1', wordCount: '', type: '0', latestChapterTitle: '' }
}
export default defineSource({ id: 'demo', name: '样本源', url: 'https://example.com', enabledFind: false, operations: {
  async search(ctx, { keyword: key, page }) { return [book(ctx, await ctx.fetchPage('https://example.com/search?q=' + encodeURIComponent(key) + '&page=' + page))] },
  async getBook(ctx, { bookUrl: url }) { return book(ctx, await ctx.fetchPage(url)) },
  async getChapters(ctx, { tocUrl: url }) { const page = await ctx.fetchPage(url); return [{ name: page.find('.chapter').text(), chapterId: resolveUrl('https://example.com', page.find('.chapter').attr('href')), index: 0, isPay: false, isVip: false, isVolume: false, tag: '' }] },
  async getContent(ctx, { chapterId: url }) { return (await ctx.fetchPage(url)).find('.body').text() },
} })
`
    writeFileSync(created.report.path, implementation)
    mkdirSync(join(project, 'tests/sources'), { recursive: true })
    writeFileSync(join(project, 'tests/sources/demo.test.ts'), `// @vitest-environment node
import { expect, it } from 'vitest'
import { loadScenario, replaySource } from '@oevery/qysg-source-kit/testing'
import source from '../../src/demo'
const files = ${JSON.stringify(files)}
for (const file of files) { it(file.split('/').pop(), async () => {
  const scenario = loadScenario(file)
  const result = await replaySource(source, scenario)
  if (result.status !== 'success') throw new Error(result.status)
  if (result.operation === 'content') expect(result.data).toBe('独立确认的第一段。')
  else if (result.operation === 'chapter') expect(result.data).toMatchObject([{ name: '第一章', chapterId: 'https://example.com/read/1' }])
  else if (result.operation === 'info' || result.operation === 'search') expect(result.operation === 'info' ? result.data : result.data[0]).toMatchObject({ name: '独立样本书', author: '样本作者', bookUrl: 'https://example.com/book/1' })
  else throw new Error(result.operation)
}) }
`)
    const verify = [
      'demo',
      ...files.flatMap(file => ['--scenario', file]),
    ]
    // 字段失配与请求编码错误，预期和场景保持冻结。
    for (const [broken, code, field] of [
      [
        implementation.replace('page.find(\'h1\')', 'page.find(\'.missing\')'),
        'parse',
        'book.name',
      ],
      [
        implementation.replace('encodeURIComponent(key)', 'key'),
        'mismatch',
        'scenario.requests',
      ],
    ]) {
      writeFileSync(created.report.path, broken)
      const failed = run(project, [...input, '--details'])
      expect(failed.exit).toBe(1)
      expect(failed.report.diagnostic).toMatchObject({ code, field, requestId: 1 })
      expect(failed.report.requests[0].match).toMatchObject({
        method: 'get',
        address: code === 'mismatch'
          ? 'https://example.com/search?q=[redacted]&B=[redacted]&page=[redacted]'
          : 'https://example.com/search?q=[redacted]&page=[redacted]',
      })
    }
    writeFileSync(created.report.path, implementation)
    mkdirSync(join(project, 'dist'))
    writeFileSync(join(project, 'dist/keep'), '默认产物不变')
    const checked = runVerify(project, verify)
    expect(checked.exit).toBe(0)
    expect(checked.report.status).toBe('passed')
    expect(checked.report.checks.every(check => check.status === 'passed')).toBe(true)
    expect(checked.report.runs.map(run => run.operation)).toEqual(['search', 'info', 'chapter', 'content'])
    expect(readFileSync(join(project, 'dist/keep'), 'utf8')).toBe('默认产物不变')
    expect(JSON.stringify(checked.report)).not.toContain('独立确认的第一段。')
    const sourceTest = join(project, 'tests/sources/demo.test.ts')
    const testBefore = readFileSync(sourceTest, 'utf8')
    writeFileSync(sourceTest, testBefore.replace('独立样本书', '错误预期'))
    const badExpected = runVerify(project, verify)
    expect(badExpected.exit).toBe(1)
    expect(badExpected.report.checks.find(check => check.name === 'source-tests')).toMatchObject({ status: 'failed' })
    expect(badExpected.report.checks.find(check => check.name === 'source-tests')).not.toHaveProperty('details')
    expect(badExpected.report.checks.find(check => check.name === 'app')?.status).toBe('passed')
  })

  it('同一回调显式发起的相同 GET 在 Node 与生成 HTML 逐次匹配', () => {
    const { project, sourceFile, verify } = contentSandbox(`async getContent(ctx, { chapterId }) {
      const [a, b] = await Promise.all([ctx.http.get(chapterId), ctx.http.get(chapterId)])
      return a.text + b.text
    }`)
    writeFileSync(sourceFile, readFileSync(sourceFile, 'utf8').replace('enabledFind: false', 'enabledFind: false, cookieJar: false'))
    const file = verify.at(-1)!
    const scenario = JSON.parse(readFileSync(file, 'utf8'))
    scenario.exchanges = [
      exchange('get', scenario.args[0], '独立确认'),
      exchange('get', scenario.args[0], '的正文。'),
    ]
    writeFileSync(file, JSON.stringify(scenario))
    const { report } = runVerify(project, verify)
    expect(report.status, JSON.stringify(report.checks)).toBe('passed')
  })

  it('会话 GET 回退到 HTTP 后再读取正文 DOM，Node 与生成 HTML 按相同顺序回放', () => {
    const { project, verify } = contentSandbox(`async getContent(ctx, { chapterId }) {
      const session = { page: '/', tokenKey: 'test' }
      const response = await ctx.http.getWithSession(chapterId + '/meta', session)
      ctx.require(response.text === '可读', 'reader.meta')
      return ctx.browser.load({ url: chapterId, script: 'document.querySelector("p").textContent' })
    }`)
    const file = verify.at(-1)!
    const scenario = JSON.parse(readFileSync(file, 'utf8'))
    scenario.exchanges = [
      exchange('get', 'https://example.com/read/meta', '可读'),
      exchange('webview', 'https://example.com/read', '<p>独立确认的正文。</p>'),
    ]
    writeFileSync(file, JSON.stringify(scenario))
    const { report } = runVerify(project, verify)
    expect(report.status, JSON.stringify(report.checks)).toBe('passed')
  })

  it.each(['webview', 'native'])('%s 会话客户端 POST 在 Node 与 HTML 回放相同的表单和业务头', (transport) => {
    const { project, verify } = contentSandbox(`async getContent(ctx) {
      const api = ctx.http.create({
        baseUrl: 'https://example.com/api/',
        headers: { 'X-Test': 'yes' },
        session: { page: '/', tokenKey: 'test', transport: '${transport}' },
      })
      return (await api("/read?raw=%20'x'", { method: 'POST', form: { q: '我的' }, formEncoding: 'gbk' })).text
    }`)
    const file = join(project, 'content.scenario.json')
    const scenario = JSON.parse(readFileSync(file, 'utf8'))
    scenario.exchanges = [
      exchange('post', 'https://example.com/api/read?raw=%20\'x\'', '独立确认的正文。', {
        headers: { 'X-Test': 'yes' },
        body: 'q=%CE%D2%B5%C4',
        followRedirects: transport !== 'native',
        contentType: 'application/x-www-form-urlencoded',
      }),
    ]
    writeFileSync(file, JSON.stringify(scenario))
    const { report } = runVerify(project, verify)
    expect(report.status, JSON.stringify(report.checks)).toBe('passed')
  })

  it('同操作第二个场景请求失配时，回放与 App 失败都指向该文件', () => {
    const { project, verify } = contentSandbox()
    const scenario = JSON.parse(readFileSync(verify[2], 'utf8'))
    scenario.exchanges = []
    writeFileSync(join(project, 'second.scenario.json'), JSON.stringify(scenario))
    const { exit, report } = runVerify(project, [...verify, '--scenario', 'second.scenario.json'])
    expect(exit).toBe(1)
    const failed = report.checks.filter(check => check.status === 'failed')
    expect(failed).toMatchObject([
      {
        name: 'replay:content',
        scenario: 'second.scenario.json',
        diagnostic: { reason: 'unexpected-request' },
      },
      { name: 'app', scenario: 'second.scenario.json' },
    ])
  })

  it('发现直开复用交付渲染器，按页面和入参核对 Node 与 HTML，并报告体积', () => {
    const { project, sourceFile } = contentSandbox()
    writeFileSync(sourceFile, readFileSync(sourceFile, 'utf8')
      .replace('enabledFind: false', 'pages: { list: \'./list.tsx\' }')
      .replace('operations: {', `operations: {
        async getHelp(ctx) { return (await ctx.http('https://example.com/help')).text },
        async getDiscoveryEntries(ctx) {
          return [{ kind: 'webview' as const, title: '书单', url: ctx.page.url('list', { title: '书单', input: { page: 1, tab: 'a&b' } }) }]
        },`))
    writeFileSync(join(project, 'src/list.tsx'), 'export default function List() { return null }')
    const file = join(project, 'menu.scenario.json')
    const recorded = run(project, [
      'record',
      'demo',
      'getDiscoveryEntries',
      '--outdir',
      join(project, 'recorded'),
    ])
    expect(recorded.exit, recorded.stderr).toBe(0)
    const menuFile = readFileSync(join(recorded.report.path, 'scenario.json'), 'utf8')
    expect(JSON.parse(menuFile)).toMatchObject({
      operation: 'getfinds',
      args: [],
      provenance: 'synthetic',
      exchanges: [],
    })
    writeFileSync(file, menuFile)
    const expected = {
      version: 1,
      sourceId: 'demo',
      operation: 'getfinds',
      expected: {
        count: 1,
        first: {
          type: 1,
          title: '书单',
          page: 'list',
          input: { tab: 'a&b', page: 1 },
        },
      },
      oracle: { method: 'manual', observedAt: '2026-12-30T00:00:00Z' },
      responseSha256: {},
    }
    const write = () => writeFileSync(join(project, 'menu.expected.json'), JSON.stringify(expected))
    write()
    const { report } = runVerify(project, [
      'demo',
      '--scenario',
      file,
      '--profile',
    ])
    expect(report.status, JSON.stringify(report.checks)).toBe('passed')
    expect(report.runs[0].evidence).toMatchObject({ expected: 'passed', appExpected: 'passed' })
    expect(report.build!.htmlBytes).toBeGreaterThan(report.build!.pageScriptBytes)
    expect(report.build!.pageScriptBytes).toBeGreaterThan(0)
    expect(report.runs[0].profile?.discovery).toMatchObject({
      pages: 1,
      bytes: expect.any(Number),
    })
    expected.expected.first.input.tab = '错误'
    write()
    const wrong = runVerify(project, ['demo', '--scenario', file])
    expect(wrong.exit).toBe(1)
    expect(wrong.report.runs[0].evidence).toMatchObject({ expected: 'failed', appExpected: 'failed' })
    expect(wrong.report.checks.find(check => check.name === 'app')?.diagnostic?.field).toBe('app.evidence.getfinds.first')
    rmSync(join(project, 'qysg.config.ts'))
    const menu = run(project, ['replay', file, '--profile'])
    expect(menu.exit).toBe(0)
    expect(menu.report.profile.discovery.pages).toBe(1)
  })

  it('inspect 列出声明，verify 定位页面名和相对入口', () => {
    const { project, sourceFile, verify } = contentSandbox()
    const source = readFileSync(sourceFile, 'utf8')
    writeFileSync(sourceFile, source.replace('operations:', 'pages: { comments: \'./pages/comments.tsx\' }, operations:'))
    const dir = join(project, 'tests/fixtures/demo')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'ok.scenario.json'), readFileSync(verify[2]))
    writeFileSync(join(dir, 'bad.scenario.json'), '{')
    const { report } = run(project, [
      'inspect',
      'demo',
      '--scenarios',
      '--json',
    ])
    expect(report).toMatchObject({
      entry: 'src/demo.ts',
      scenarios: [
        {
          file: 'tests/fixtures/demo/bad.scenario.json',
          diagnostic: { field: 'scenario.file' },
        },
        { file: 'tests/fixtures/demo/ok.scenario.json', operation: 'getContent', provenance: 'synthetic' },
      ],
      operations: ['getContent'],
      pages: { comments: './pages/comments.tsx' },
    })
    const failed = runVerify(project, ['demo', '--details'])
    expect(failed.report.checks).toContainEqual(expect.objectContaining({
      name: 'replay',
      scenario: 'tests/fixtures/demo/bad.scenario.json',
      status: 'failed',
    }))
    expect(failed.report.checks).toContainEqual(expect.objectContaining({
      name: 'build',
      diagnostic: expect.objectContaining({ code: 'page.entry.not-found', page: 'comments', sourceId: 'demo' }),
      details: expect.objectContaining({ file: 'src/pages/comments.tsx', phase: 'resolve' }),
    }))
  })

  it('verify --details 定位类型、断言和另一源的构建失败', () => {
    const { project, sourceFile, testFile, verify } = contentSandbox()
    const source = readFileSync(sourceFile, 'utf8')
    writeFileSync(sourceFile, `const typeProbe: number = 'type-probe-input'
void typeProbe
${source}`)
    writeFileSync(testFile, readFileSync(testFile, 'utf8').replace('独立确认的正文。', 'assertion-probe-input'))
    writeFileSync(join(project, 'src/other.ts'), source.replace('id: \'demo\'', 'id: \'wrongid\''))

    const { exit, report } = runVerify(project, [...verify, '--details'])
    expect(exit).toBe(1)
    expect(report.status).toBe('failed')
    expect(report.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        name: 'project-types',
        status: 'failed',
        details: {
          file: 'src/demo.ts',
          line: 1,
          column: 7,
          code: 'TS2322',
        },
      }),
      expect.objectContaining({
        name: 'source-tests',
        status: 'failed',
        details: { file: 'tests/sources/demo.test.ts', test: '正文符合独立预期' },
      }),
      expect.objectContaining({
        name: 'build',
        status: 'failed',
        details: { file: 'src/other.ts', phase: 'identity' },
      }),
      expect.objectContaining({ name: 'app', status: 'skipped' }),
    ]))
    expect(JSON.stringify(report)).not.toContain('type-probe-input')
    expect(JSON.stringify(report)).not.toContain('assertion-probe-input')
  })

  it('目标源无法加载时，verify --details 仍保留语法错误的位置', () => {
    const { project, sourceFile, verify } = contentSandbox()
    writeFileSync(sourceFile, `export const broken = ;\n${readFileSync(sourceFile, 'utf8')}`)

    const { exit, report } = runVerify(project, [...verify, '--details'])
    expect(exit).toBe(1)
    expect(report.status).toBe('failed')
    expect(report.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        name: 'project-types',
        status: 'failed',
        details: {
          file: 'src/demo.ts',
          line: 1,
          column: 23,
          code: 'TS1109',
        },
      }),
      expect.objectContaining({
        name: 'source-load',
        status: 'failed',
        diagnostic: { code: 'operation', field: 'source.file' },
      }),
      ...[
        'source-tests',
        'replay',
        'build',
        'app',
      ].map(name =>
        expect.objectContaining({
          name,
          status: 'skipped',
          diagnostic: { code: 'dependency', field: 'source-load' },
        }),
      ),
    ]))
    expect(report.runs).toEqual([])
  })

  it('verify 缺少源测试和默认场景时分别报告缺项', () => {
    const { project, testFile } = contentSandbox()
    rmSync(testFile)
    const result = runVerify(project, ['demo'])
    expect(result.exit).toBe(1)
    expect(result.report.status).toBe('incomplete')
    expect(result.report.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        name: 'source-tests',
        status: 'skipped',
        diagnostic: { code: 'missing', field: 'tests/sources/demo.test.ts' },
      }),
      expect.objectContaining({
        name: 'replay',
        status: 'skipped',
        diagnostic: { code: 'missing', field: 'scenario' },
      }),
    ]))
  })

  it.each([
    {
      reason: '没有用例',
      ok: true,
      pending: 0,
      status: 'skipped',
    },
    {
      reason: '用例全部跳过',
      ok: true,
      pending: 1,
      status: 'skipped',
    },
    {
      reason: '测试进程失败且没有用例',
      ok: false,
      pending: 0,
      status: 'failed',
    },
  ])('源测试报告$reason 时不能通过', ({ ok, pending, status }) => {
    const report = {
      numPassedTests: 0,
      numFailedTests: 0,
      numPendingTests: pending,
      numTodoTests: 0,
    }
    expect(summarizeSourceTests(ok, report)).toEqual({
      status,
      counts: { passed: 0, failed: 0, skipped: pending },
    })
  })

  it('verify 将通过测试与 todo 混合的源报告为未完成', () => {
    const { project, testFile, verify } = contentSandbox()
    writeFileSync(testFile, `${readFileSync(testFile, 'utf8')}
it.todo('尚未验收的正文分支')
`)
    const checked = runVerify(project, verify)
    expect(checked.exit).toBe(1)
    expect(checked.report.status).toBe('incomplete')
    expect(checked.report.checks.find(check => check.name === 'source-tests')).toMatchObject({
      status: 'skipped',
      counts: { passed: 1, failed: 0, skipped: 1 },
    })
    expect(checked.report.checks.filter(check => check.name !== 'source-tests').every(check => check.status === 'passed')).toBe(true)
  })

  it('verify 的 App 计时器正常等待、取消定时回调，并在完成或截止后清理后台任务', () => {
    const { project, sourceFile, verify } = contentSandbox(`
  async getHelp() {
    setTimeout(() => {}, 60000)
    setInterval(() => {}, 60000)
    return '定时帮助'
  },
  async getContent(ctx, { chapterId: url }) {
    let cancelledCallbackRan = false
    const timeout = setTimeout(() => { cancelledCallbackRan = true }, 1)
    clearTimeout(timeout)
    const interval = setInterval(() => { cancelledCallbackRan = true }, 1)
    clearInterval(interval)
    await new Promise<void>(resolve => setTimeout(resolve, 10))
    ctx.require(!cancelledCallbackRan, 'timer.cancel')
    return (await ctx.fetchPage(url)).text()
  }`)
    const checked = runVerify(project, verify)
    expect(checked.exit).toBe(0)
    expect(checked.report.status).toBe('passed')
    expect(checked.report.checks.every(check => check.status === 'passed')).toBe(true)
    // Node 回放不调用帮助；这些长计时器只属于 App，未清理便无法在子进程期限内退出。
    writeFileSync(sourceFile, readFileSync(sourceFile, 'utf8').replace('return \'定时帮助\'', 'return new Promise<string>(resolve => setTimeout(() => resolve(\'迟到帮助\'), 60001))'))
    const timedOut = runVerify(project, [...verify, '--operation-ms', '100'])
    expect(timedOut.exit).toBe(1)
    expect(timedOut.report.checks.find(check => check.name === 'app')).toMatchObject({
      status: 'failed',
      diagnostic: { code: 'timeout' },
    })
    expect(timedOut.report.runs[0].status).toBe('success')
  })

  it.each(['tool', 'app'])('verify 在真实子进程等待 %s 时可被 SIGINT 取消并清理', async (mode) => {
    const project = mode === 'tool'
      ? sandbox()
      : contentSandbox(`
      async getContent(ctx, { chapterId: url }) { return (await ctx.fetchPage(url)).text() },
      async getHelp() {
        setInterval(() => {}, 60000)
        return new Promise<string>(resolve => setTimeout(() => resolve('迟到帮助'), 60001))
      }`).project
    if (mode === 'tool') {
      expect(run(project, [
        'new',
        'demo',
        '--name',
        '等待验证',
        '--url',
        'https://example.com',
      ]).exit).toBe(0)
    }
    const preload = join(project, 'waiting.mjs')
    writeFileSync(preload, mode === 'tool'
      ? `import cp from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
const execute = cp.execFile
cp.execFile = (file, args, options, callback) => {
  const child = execute(file, ['-e', 'setInterval(() => {}, 1000)'], options, callback)
  child.once('spawn', () => process.stderr.write('VERIFY_WAITING\\n'))
  return child
}
syncBuiltinESMExports()
`
      : `import { BrowserWindow } from 'happy-dom'
const schedule = BrowserWindow.prototype.setTimeout
BrowserWindow.prototype.setTimeout = function (callback, delay, ...args) {
  const timer = schedule.call(this, callback, delay, ...args)
  if (delay === 60001) process.stderr.write('VERIFY_WAITING\\n')
  return timer
}
`)
    const args = [
      'verify',
      'demo',
      ...(mode === 'app'
        ? [
            '--scenario',
            join(project, 'content.scenario.json'),
          ]
        : []),
    ]
    const child = spawn(process.execPath, [
      '--import',
      'tsx',
      '--import',
      preload,
      'node_modules/@oevery/qysg-source-kit/bin/qysg.mjs',
      'source',
      ...args,
    ], {
      cwd: project,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    child.stdout.on('data', chunk => stdout += String(chunk))
    let sent = false
    child.stderr.on('data', (chunk) => {
      if (!sent && String(chunk).includes('VERIFY_WAITING')) {
        sent = true
        child.kill('SIGINT')
      }
    })
    const exit = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill('SIGKILL')
        reject(new Error(sent ? '取消后未退出' : '未进入指定等待'))
      }, processTimeout)
      child.once('error', reject)
      child.once('close', (code) => {
        clearTimeout(timer)
        resolve(code)
      })
    })
    expect(sent).toBe(true)
    expect(exit).toBe(130)
    const report: VerifyReport = JSON.parse(stdout)
    expect(report.diagnostic?.code).toBe('cancelled')
    expect(report.checks.find(check => check.name === 'build')?.status).toBe(mode === 'tool'
      ? 'skipped'
      : 'passed')
    if (mode === 'app') {
      expect(report.checks.find(check => check.name === 'app')).toMatchObject({
        status: 'failed',
        diagnostic: { code: 'cancelled' },
      })
    }
    expect(existsSync(join(project, 'dist'))).toBe(false)
  })
})
