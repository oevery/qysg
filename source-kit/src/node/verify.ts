import type { SourceDefinition } from '../types/index.ts'
import type { ContentExpectation, EvidenceReport } from './evidence.ts'
import type { RunOptions, RunResult, Scenario } from './run.ts'
import { deepStrictEqual } from 'node:assert'
import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import process from 'node:process'
import { createContext, runInContext } from 'node:vm'
import { Window } from 'happy-dom'
import { NATIVE_IDENTITY_SCRIPT, SESSION_GET_SCRIPT, SESSION_POST_SCRIPT } from '../app/native.ts'
import { APP_OPERATIONS } from '../app/protocol.ts'
import { percentEncodeGBK } from '../core/encoding.ts'
import { SourceError } from '../core/errors.ts'
import { SourceDefinitionError } from '../core/source-definition.ts'
import { PageError } from '../vite/pages.ts'
import { buildSources, SourceBuildError } from './build.ts'
import { ProjectConfigError } from './config.ts'
import { checkContentExpectation, EvidenceError, scenarioEvidence } from './evidence.ts'
import { ROOT } from './paths.ts'
import { loadSource } from './record.ts'
import { replaySource, replayTransport, runOperation, scenarioInputs, summarizeRun } from './run.ts'
import { loadScenario, scenarioFiles, scenarioPath } from './samples.ts'

interface Check {
  scenario?: string
  name: string
  status: 'passed' | 'failed' | 'skipped'
  diagnostic?: { code: string, field?: string, reason?: string, requestId?: number, replacement?: string, sourceId?: string, page?: string }
  command?: string
  counts?: { passed: number, failed: number, skipped: number }
  details?: {
    file?: string
    line?: number
    column?: number
    code?: string
    test?: string
    phase?: string
    pages?: { sourceId: string, page?: string, file?: string, code: string }[]
  }
}

function tool(file: string, args: string[], signal?: AbortSignal): Promise<{ ok: boolean, stdout: string }> {
  return new Promise((resolve) => {
    const child = execFile(process.execPath, [file, ...args], {
      cwd: ROOT,
      signal,
      timeout: 30000,
      maxBuffer: 8 * 1024 * 1024,
    }, (error, stdout) => resolve({ ok: !error, stdout }))
    child.stdin?.end()
  })
}

function typeFailure(stdout: string, configFile: string): Check['details'] {
  const match = /^(?:(.+)\((\d+),(\d+)\): )?error (TS\d+):/m.exec(stdout)
  if (!match)
    return { file: configFile }
  const [, file, line, column, code] = match
  return file
    ? {
        file: relative(ROOT, resolve(ROOT, file)),
        line: Number(line),
        column: Number(column),
        code,
      }
    : { file: configFile, code }
}

export function summarizeSourceTests(ok: boolean, report: { numPassedTests: number, numFailedTests: number, numPendingTests: number, numTodoTests: number }): Pick<Check, 'counts' | 'status'> {
  const counts = { passed: report.numPassedTests, failed: report.numFailedTests, skipped: report.numPendingTests + report.numTodoTests }
  const status = !ok || counts.failed
    ? 'failed'
    : counts.skipped || !counts.passed
      ? 'skipped'
      : 'passed'
  return { counts, status }
}

// 用模拟身份执行生成的 WebView 脚本。GET 沿用普通请求回放，POST 禁止游客回退。
async function replaySession(page: string, script: string, replay: ReturnType<typeof replayTransport>) {
  let pending: ReturnType<typeof replay.request> | undefined
  class OfflineXHR {
    method = ''
    url = ''
    headers: Record<string, string> = {}
    open(method: string, url: string, isAsync?: boolean) {
      if (isAsync !== false)
        throw new Error('会话 POST 必须使用同步 XHR')
      this.method = method
      this.url = url
    }

    setRequestHeader(key: string, value: string) {
      this.headers[key.toLowerCase()] = value
    }

    send(body: string | null) {
      if (this.method !== 'POST' || this.headers.authorization !== 'Bearer offline')
        throw new Error('缺少会话身份')
      delete this.headers.authorization
      pending = replay.request('post', this.url, { headers: this.headers, body: body ?? '' })
    }
  }
  runInContext(script, createContext({
    location: new URL(page),
    localStorage: {
      getItem: () => 'offline',
    },
    document: {
      createElement: () => ({}),
      head: {
        appendChild() {},
      },
    },
    XMLHttpRequest: OfflineXHR,
  }))
  if (!pending)
    return null
  const { statusCode, data } = await pending
  return JSON.stringify({ statusCode, data })
}

/** 只核对构建出的 App 出口；页面规则仍由源、请求匹配仍由 replayTransport 拥有。 */
async function checkApp(html: string, source: SourceDefinition, options: RunOptions, scenario?: Scenario, result?: RunResult, expected?: ContentExpectation) {
  const dom = new Window()
  let finished = false
  try {
    const replay = scenario
      ? replayTransport(scenario, options.defaultUA)
      : undefined
    const cache = new Map(Object.entries(scenario?.initialCache ?? {}))
    const nativeToken = randomUUID()
    let operationDeadline = Infinity
    let ready = false
    const errors: unknown[] = []
    // 计时器归本次 DOM 管理，关闭时一并清理后台回调。
    const scope: Record<string, any> = {
      document: dom.document,
      Node: dom.Node,
      URL,
      URLSearchParams,
      atob,
      btoa,
      console: {
        log() {},
        warn() {},
        error() {},
      },
      addEventListener: dom.addEventListener.bind(dom),
      setTimeout: dom.setTimeout.bind(dom),
      clearTimeout: dom.clearTimeout.bind(dom),
      setInterval: dom.setInterval.bind(dom),
      clearInterval: dom.clearInterval.bind(dom),
    }
    scope.window = scope
    scope.flutter_inappwebview = {
      async callHandler(name: string, ...args: any[]) {
        if (name === 'cache.get')
          return cache.get(args[0]) ?? null
        if (name === 'cache.set') {
          cache.set(args[0], args[1])
          return null
        }
        if (name === 'cache.remove') {
          cache.delete(args[0])
          return null
        }
        if (name === 'utf8ToGbkUrlEncoded')
          return percentEncodeGBK(args[0])
        if (name === 'base64encode')
          return Buffer.from(args[0]).toString('base64')
        if (name === 'CookieJar') {
          ready = typeof scope.gethelp === 'function' && Object.entries(APP_OPERATIONS)
            .filter(([, mapping]) => typeof source.operations[mapping.operation] === 'function')
            .every(([key]) => typeof scope[key] === 'function')
        }
        if (name === 'log')
          errors.push(args[0])
        if (name === 'webview' && replay && !finished) {
          if (args[1]?.startsWith(NATIVE_IDENTITY_SCRIPT)) {
            return runInContext(args[1], createContext({
              location: new URL(args[0]),
              localStorage: {
                getItem: () => nativeToken,
              },
            }))
          }
          if (args[1]?.startsWith(SESSION_GET_SCRIPT))
            return null
          if (args[1]?.startsWith(SESSION_POST_SCRIPT))
            return replaySession(args[0], args[1], replay)
          if (args[5] || args[6])
            throw new Error('DOM 回放仅支持同步阅读脚本')
          return replay.load({
            url: args[0],
            script: args[1],
            html: args[2],
            body: args[3],
            headers: JSON.parse(args[4]),
          }, options.requestMs, operationDeadline)
        }
        if (name === 'http') {
          if (!replay || finished)
            throw new Error('未提供 App 回放场景')
          const headers = JSON.parse(args[3])
          // 会话身份由回放环境提供，场景只匹配书源声明的业务头。
          if (headers.authorization === `Bearer ${nativeToken}`)
            delete headers.authorization
          return replay.request(args[0], args[1], {
            body: args[2],
            headers,
            followRedirects: args[4],
          })
        }
        return null
      },
    }
    const scripts = html.split('<script>')
    if (scripts.length !== 2 || scripts[1].split('</script>').length !== 2)
      throw new Error('App 入口不唯一')
    runInContext(scripts[1].split('</script>')[0], createContext(scope))
    // App 检查也消费已有执行器的截止/取消，不再维护一套等待器。
    if (result)
      operationDeadline = performance.now() + result.budget.operationMs
    const observed = await runOperation({
      id: source.id,
      name: source.name,
      url: source.url,
      operations: {
        async getContent() {
          if (!ready || typeof await scope.gethelp() !== 'string')
            throw new Error('App 未正确就绪')
          if (scenario && result) {
            if (result.status === 'failed')
              throw new Error('源回放失败，不作为 App 兼容通过')
            const value = await scope[scenario.operation](...scenarioInputs(scenario.operation, scenario.args))
            if (typeof value !== 'string' || errors.length)
              throw new Error('App 返回或诊断异常')
            if (expected)
              checkContentExpectation(value, expected)
            const expectedApp = APP_OPERATIONS[scenario.operation].encodeResult(result.data, source)
            if (typeof expectedApp !== 'string')
              throw new TypeError('场景的 App 返回应为字符串')
            const plainText = scenario.operation === 'content' || scenario.operation === 'gethelp'
            deepStrictEqual(plainText
              ? value
              : JSON.parse(value), plainText
              ? expectedApp
              : JSON.parse(expectedApp))
            replay!.finish()
          }
          return ''
        },
      },
    }, 'content', ['app'], {
      ...options,
      scenario: undefined,
      network: false,
      transport: undefined,
    })
    if (observed.status === 'failed')
      throw new SourceError(observed.diagnostic!.code, { sourceId: source.id, operation: scenario?.operation ?? 'gethelp', field: 'app.output' })
  }
  finally {
    finished = true
    await dom.happyDOM.close()
  }
}

/** 组合现有检查，不安装工具、不联网采样，构建仅写专用临时目录。 */
export async function verifySource(id: string, options: RunOptions & { scenarioFiles?: string[], details?: boolean, requireEvidence?: boolean } = {}) {
  const checks: Check[] = []
  const runs: { file: string, result: RunResult, scenario: Scenario, evidence?: EvidenceReport, expectation?: ContentExpectation }[] = []
  const cancelled = () => options.signal?.aborted === true
  function report() {
    const status = cancelled() || checks.some(check => check.status === 'failed')
      ? 'failed'
      : checks.some(check => check.status === 'skipped')
        ? 'incomplete'
        : 'passed'
    return {
      version: 1,
      sourceId: id,
      status,
      ...(cancelled()
        ? {
            diagnostic: { code: 'cancelled', field: 'verify.signal' },
          }
        : {}),
      checks,
      runs: runs.map(({ file, result, evidence }) => ({
        file,
        ...summarizeRun(result),
        evidence,
        ...(options.details
          ? { data: result.data }
          : {}),
      })),
      limits: ['仅回放列出的场景；解析语义由源测试及已关联的独立预期保障。', 'App 为本地桥接契约检查，不代表真实站点、原生登录或设备验收。'],
    }
  }
  const resolveTool = createRequire(join(ROOT, 'package.json')).resolve
  const configs = existsSync(join(ROOT, 'tsconfig.runtime.json')) && existsSync(join(ROOT, 'tsconfig.node.json'))
    ? ['runtime', 'node']
    : ['project']
  for (const config of configs) {
    const name = config === 'node'
      ? 'tools-types'
      : `${config}-types`
    if (cancelled()) {
      checks.push({
        name,
        status: 'skipped',
        diagnostic: { code: 'cancelled', field: name },
      })
      continue
    }
    const configFile = config === 'project'
      ? 'tsconfig.json'
      : `tsconfig.${config}.json`
    const result = await tool(resolveTool('typescript/bin/tsc'), ['-p', configFile, '--pretty', 'false'], options.signal)
    const check: Check = {
      name,
      status: result.ok ? 'passed' : 'failed',
      command: config === 'project'
        ? 'pnpm exec tsc -p tsconfig.json'
        : `pnpm typecheck:${config === 'runtime'
          ? 'runtime'
          : 'tools'}`,
    }
    if (!result.ok) {
      check.diagnostic = {
        code: cancelled()
          ? 'cancelled'
          : 'tool',
        field: name,
      }
      if (options.details && !cancelled())
        check.details = typeFailure(result.stdout, configFile)
    }
    checks.push(check)
  }
  let source: SourceDefinition | undefined
  if (!cancelled()) {
    try {
      source = await loadSource(id)
    }
    catch (error) {
      const diagnostic = error instanceof SourceDefinitionError
        ? { code: 'operation', field: error.field, replacement: error.replacement }
        : { code: 'operation', field: 'source.file' }
      checks.push({ name: 'source-load', status: 'failed', diagnostic })
    }
  }
  if (!source) {
    for (const name of [
      'source-tests',
      'replay',
      'build',
      'app',
    ]) {
      const diagnostic = cancelled()
        ? { code: 'cancelled', field: name }
        : { code: 'dependency', field: 'source-load' }
      checks.push({ name, status: 'skipped', diagnostic })
    }
    return report()
  }
  const test = `tests/sources/${id}.test.ts`
  const testCommand = `pnpm exec vitest run ${test}`
  if (!existsSync(join(ROOT, test)) || cancelled()) {
    checks.push({
      name: 'source-tests',
      status: 'skipped',
      command: testCommand,
      diagnostic: {
        code: cancelled()
          ? 'cancelled'
          : 'missing',
        field: test,
      },
    })
  }
  else {
    // Vitest 4 和 5 的默认报告位置不同，显式指定独立文件以隔离并发验证。
    const temp = mkdtempSync(join(tmpdir(), 'qysg-vitest-'))
    const output = join(temp, 'report.json')
    const check: Check = { name: 'source-tests', status: 'failed', command: testCommand }
    try {
      const vitest = join(dirname(resolveTool('vitest/package.json')), 'vitest.mjs')
      const result = await tool(vitest, [
        'run',
        test,
        '--reporter=json',
        `--outputFile=${output}`,
      ], options.signal)
      const report: Parameters<typeof summarizeSourceTests>[1] & {
        testResults?: { name: string, status: string, assertionResults: { status: string, fullName: string }[] }[]
      } = JSON.parse(readFileSync(output, 'utf8'))
      Object.assign(check, summarizeSourceTests(result.ok, report))
      if (options.details && check.status === 'failed' && !cancelled()) {
        const suite = report.testResults?.find(suite => suite.status === 'failed')
        const failed = suite?.assertionResults.find(assertion => assertion.status === 'failed')
        check.details = {
          file: suite
            ? relative(ROOT, resolve(ROOT, suite.name))
            : test,
          test: failed?.fullName.trim(),
        }
      }
    }
    catch {
      check.status = 'failed'
      check.diagnostic = {
        code: cancelled()
          ? 'cancelled'
          : 'tool',
        field: test,
      }
      if (options.details && !cancelled())
        check.details = { file: test }
    }
    finally { rmSync(temp, { recursive: true, force: true }) }
    checks.push(check)
  }
  const files = options.scenarioFiles ?? scenarioFiles(id)
  if (!files.length) {
    checks.push({
      name: 'replay',
      status: 'skipped',
      diagnostic: { code: 'missing', field: 'scenario' },
    })
  }
  for (const file of files) {
    const path = scenarioPath(file)
    if (cancelled()) {
      checks.push({
        name: 'replay',
        scenario: path,
        status: 'skipped',
        diagnostic: { code: 'cancelled', field: 'scenario' },
      })
      break
    }
    try {
      const scenario = loadScenario(file)
      const result = await replaySource(source, scenario, options)
      const entry: typeof runs[number] = { file: path, result, scenario }
      runs.push(entry)
      checks.push({
        name: `replay:${scenario.operation}`,
        scenario: path,
        status: result.status === 'failed'
          ? 'failed'
          : 'passed',
        diagnostic: result.diagnostic,
      })
      try {
        const { expectation, ...evidence } = scenarioEvidence(file, scenario)
        entry.evidence = evidence
        entry.expectation = expectation
        if (expectation && result.status !== 'failed') {
          checkContentExpectation(result.data, expectation)
          evidence.expected = 'passed'
        }
        if (options.requireEvidence || expectation) {
          const complete = evidence.expected === 'passed' && (!options.requireEvidence || evidence.requests === 'complete')
          checks.push({
            name: `evidence:${scenario.operation}`,
            scenario: path,
            status: complete ? 'passed' : 'skipped',
            ...(!complete
              ? {
                  diagnostic: { code: 'missing', field: 'evidence.required' },
                }
              : {}),
          })
        }
      }
      catch (error) {
        entry.evidence ??= {
          provenance: scenario.provenance,
          requests: 'partial',
          expected: 'failed',
          appExpected: 'not-run',
          missing: [],
          live: 'not-run',
          device: 'not-run',
        }
        entry.evidence.expected = 'failed'
        checks.push({
          name: `evidence:${scenario.operation}`,
          scenario: path,
          status: 'failed',
          diagnostic: {
            code: 'evidence',
            field: error instanceof EvidenceError
              ? error.field
              : 'evidence.input',
          },
        })
      }
    }
    catch {
      checks.push({
        name: 'replay',
        scenario: path,
        status: 'failed',
        diagnostic: { code: 'operation', field: 'scenario.file' },
      })
    }
  }
  if (cancelled()) {
    checks.push({
      name: 'build',
      status: 'skipped',
      diagnostic: { code: 'cancelled', field: 'build' },
    })
    checks.push({
      name: 'app',
      status: 'skipped',
      diagnostic: { code: 'cancelled', field: 'app' },
    })
  }
  else {
    const temp = mkdtempSync(join(tmpdir(), 'qysg-verify-'))
    try {
      const output = await buildSources({
        outdir: join(temp, 'dist'),
      })
      checks.push({
        name: 'build',
        status: output.warnings.length ? 'failed' : 'passed',
      })
      let appScenario: string | undefined
      try {
        if (cancelled())
          throw new Error('cancelled')
        const html = readFileSync(join(output.outdir, 'html', `${id}.html`), 'utf8')
        await checkApp(html, source, options)
        for (const entry of runs) {
          const { scenario, result, expectation } = entry
          if (cancelled())
            throw new Error('cancelled')
          try {
            await checkApp(html, source, options, scenario, result, expectation)
            if (expectation)
              entry.evidence!.appExpected = 'passed'
          }
          catch (error) {
            appScenario = entry.file
            if (expectation)
              entry.evidence!.appExpected = 'failed'
            throw error
          }
        }
        checks.push({ name: 'app', status: 'passed' })
      }
      catch (error) {
        checks.push({
          name: 'app',
          scenario: appScenario,
          status: 'failed',
          diagnostic: {
            code: cancelled()
              ? 'cancelled'
              : error instanceof SourceError
                ? error.code
                : 'contract',
            field: 'app.output',
          },
        })
      }
    }
    catch (error) {
      const check: Check = {
        name: 'build',
        status: 'failed',
        diagnostic: { code: 'build', field: 'artifacts' },
      }
      const failures = error instanceof AggregateError
        ? error.errors
        : [error]
      const pages = failures.flatMap((failure) => {
        if (!(failure instanceof SourceBuildError && failure.cause instanceof PageError))
          return []
        const { sourceId, page, file, code } = failure.cause
        return [
          { sourceId, page, file, code },
        ]
      })
      const current = pages.find(item => item.sourceId === id) ?? pages[0]
      if (current) {
        const { code, sourceId, page, file } = current
        check.diagnostic = { code, sourceId, page, field: 'pages' }
        if (options.details) {
          check.details = {
            file,
            phase: code.startsWith('page.entry') || code.endsWith('invalid')
              ? 'resolve'
              : 'compile',
            pages,
          }
        }
      }
      else if (options.details) {
        const [failure] = failures
        if (failure instanceof SourceBuildError)
          check.details = { file: failure.file, phase: failure.phase }
        else if (failure instanceof ProjectConfigError)
          check.details = { file: 'qysg.config.ts', phase: 'config', code: failure.field }
      }
      checks.push(check)
      checks.push({
        name: 'app',
        status: 'skipped',
        diagnostic: { code: 'dependency', field: 'build' },
      })
    }
    finally { rmSync(temp, { recursive: true, force: true }) }
  }
  return report()
}
