// @vitest-environment node

import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { commandArgs, OperationInputError } from '../../../source-kit/src/node/operation-input'
import { integrationTimeout, processTimeout, runNode } from '../../../source-kit/tests/node/process'
import { exchange, fixture } from '../sources/scenarios'

const root = fileURLToPath(new URL('../../', import.meta.url))
const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true })
})
function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'qysg-cli-'))
  dirs.push(dir)
  return dir
}
function args(input: string[], preload?: string) {
  return [
    '--import',
    'tsx',
    ...preload
      ? ['--import', preload]
      : [],
    'node_modules/@oevery/qysg-source-kit/bin/qysg.mjs',
    'source',
    ...input,
  ]
}
function run(input: string[], preload?: string) {
  const result = runNode(args(input, preload), root)
  return {
    status: result.status,
    json: JSON.parse(result.stdout),
    stderr: result.stderr,
  }
}

const bookUrl = 'https://aabook.xyz/book-6580.html'
function scenario(requestUrl = bookUrl) {
  const file = join(sandbox(), 'scenario.json')
  writeFileSync(file, JSON.stringify({
    version: 1,
    sourceId: 'fqsk',
    operation: 'info',
    args: [bookUrl],
    provenance: 'synthetic',
    exchanges: [
      exchange('get', requestUrl, fixture('fqsk', 'info')),
    ],
  }))
  return file
}

it('具名操作输入拒绝数组并报告字段', () => {
  expect(() => commandArgs('getfinds', [])).toThrow(expect.objectContaining({ constructor: OperationInputError, field: 'operation.input' }))
})

describe('最小操作 CLI 的真实进程', { timeout: integrationTimeout }, () => {
  it('关闭 stdin 仍可离线回放，stdout 为摘要 JSON', () => {
    const file = scenario()
    const result = run(['replay', file])
    expect(result.status, result.stderr).toBe(0)
    expect(result.json).toMatchObject({
      version: 1,
      status: 'success',
      sourceId: 'fqsk',
      operation: 'info',
      responseCount: 1,
    })
    expect(JSON.stringify(result.json)).not.toContain('时间可以停止')
    expect(result.stderr).toBe('')
  })

  it('操作输入与离线场景不符时报告输入差异', () => {
    const mismatch = run([
      'run',
      'fqsk',
      'getBook',
      '{"bookUrl":"https://aabook.xyz/other"}',
      '--scenario',
      scenario(),
    ])
    expect(mismatch.status).toBe(1)
    expect(mismatch.json.diagnostic).toMatchObject({ code: 'mismatch', field: 'scenario.input' })
  })

  it('请求与离线场景不符时报告请求差异', () => {
    const mismatchRequest = run([
      'replay',
      scenario(`${bookUrl}?mismatch`),
    ])
    expect(mismatchRequest.status).toBe(1)
    expect(mismatchRequest.json.diagnostic).toMatchObject({ code: 'mismatch', field: 'scenario.requests' })
  })

  it('关闭 stdin 仍可导入初始页面，stdout 为摘要 JSON', () => {
    const dir = sandbox()
    const page = join(dir, 'initial.html')
    writeFileSync(page, '<p>初始页面</p>')
    const imported = run([
      'import',
      page,
      '--outdir',
      join(dir, 'imports'),
    ])
    expect(imported.status).toBe(0)
    expect(imported.json.status).toBe('candidate')
    expect(JSON.parse(readFileSync(join(imported.json.path, 'sample.json'), 'utf8')).sourceId).toBeNull()
  })

  it('未授权网络且没有离线材料时非零退出', () => {
    const offline = run([
      'run',
      'fqsk',
      'getBook',
      JSON.stringify({ bookUrl }),
    ])
    expect(offline.status).not.toBe(0)
    expect(offline.json.diagnostic.code).toBe('unsupported')
  })

  it('具名操作缺少必填字段时非零退出并报告该字段', () => {
    const invalid = run(['run', 'fqsk', 'getBook', '{}'])
    expect(invalid.status).toBe(1)
    expect(invalid.json.diagnostic).toMatchObject({ code: 'operation', field: 'operation.input.bookUrl', reason: 'missing-argument' })
    expect(invalid.stderr).not.toBe('')
  })

  it('发现入口拒绝额外字段并报告输入定位', () => {
    const invalid = run([
      'run',
      'fqsk',
      'getDiscoveryEntries',
      '{"extra":true}',
    ])
    expect(invalid.status, invalid.stderr).toBe(1)
    expect(invalid.json.diagnostic).toMatchObject({ code: 'operation', field: 'operation.input', reason: 'invalid-value' })
  })

  it('回放文件缺失时非零退出并报告文件定位', () => {
    const missing = run([
      'replay',
      join(sandbox(), 'missing.json'),
    ])
    expect(missing.status).toBe(1)
    expect(missing.json.diagnostic).toMatchObject({ code: 'io', field: 'scenario.file' })
  })

  it('未知操作名非零退出并报告操作定位', () => {
    const unknown = run(['run', 'fqsk', 'info', '{}'])
    expect(unknown.status).toBe(1)
    expect(unknown.json.diagnostic).toMatchObject({ code: 'operation', field: 'cli.operation' })
  })

  it('超时后迟到的网络替身不写成功记录，进程仍非零退出', () => {
    const dir = sandbox()
    const preload = join(dir, 'network.mjs')
    writeFileSync(preload, 'globalThis.fetch = async () => new Promise(resolve => setTimeout(() => resolve(new Response("late")), 100));')
    const output = join(dir, 'records')
    const result = run([
      'run',
      'fqsk',
      'getBook',
      '{"bookUrl":"https://aabook.xyz/book-6580.html"}',
      '--network',
      '--record',
      '--outdir',
      output,
      '--request-ms',
      '20',
    ], preload)
    expect(result.status).not.toBe(0)
    expect(result.json.diagnostic).toMatchObject({ code: 'timeout', field: 'request.deadline' })
    expect(existsSync(output)).toBe(false)
  })

  it('响应落盘后注入 manifest 写入故障，旧样本和非零报告均保留', () => {
    const dir = sandbox()
    writeFileSync(join(dir, 'old.html'), '旧成功样本')
    const preload = join(dir, 'fault.mjs')
    writeFileSync(preload, [
      'import fs from "node:fs";',
      'import { syncBuiltinESMExports } from "node:module";',
      'const write = fs.writeFileSync;',
      'fs.writeFileSync = (path, ...args) => { if (String(path).endsWith("scenario.json")) throw new Error("injected write failure"); return write(path, ...args); };',
      'syncBuiltinESMExports();',
      'globalThis.fetch = async () => new Response(fs.readFileSync("tests/fixtures/fqsk/info.html"));',
    ].join('\n'))
    const output = dir
    const result = run([
      'run',
      'fqsk',
      'getBook',
      '{"bookUrl":"https://aabook.xyz/book-6580.html"}',
      '--network',
      '--record',
      '--outdir',
      output,
    ], preload)
    expect(result.status).not.toBe(0)
    expect(result.json.diagnostic).toMatchObject({ code: 'io', field: 'sample.write' })
    expect(readFileSync(join(dir, 'old.html'), 'utf8')).toBe('旧成功样本')
    expect(readdirSync(dir).sort()).toEqual(['fault.mjs', 'old.html'])
    expect(result.json.path).toBeUndefined()
  })

  it('真实 SIGINT 在请求开始后产生 cancelled，清理后退出且无写盘', async () => {
    const dir = sandbox()
    const preload = join(dir, 'waiting.mjs')
    writeFileSync(preload, 'globalThis.fetch = async () => { process.stderr.write("WAITING\\n"); return new Promise(() => {}); };')
    const output = join(dir, 'records')
    const command = args([
      'run',
      'fqsk',
      'getBook',
      JSON.stringify({ bookUrl }),
      '--network',
      '--record',
      '--outdir',
      output,
    ], preload)
    const child = spawn(process.execPath, command, {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (data) => {
      stdout += data
    })
    let sent = false
    child.stderr.setEncoding('utf8').on('data', (data) => {
      stderr += data
      if (!sent && stderr.includes('WAITING')) {
        sent = true
        child.kill('SIGINT')
      }
    })
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, processTimeout)
    const status = await new Promise<number | null>((resolve, reject) => {
      child.once('error', reject)
      child.once('close', resolve)
    }).finally(() => clearTimeout(timer))
    const diagnostic = `node ${JSON.stringify(command)}\n退出码: ${status}\nstdout:\n${stdout}\nstderr:\n${stderr}`
    expect(timedOut, diagnostic).toBe(false)
    expect(sent, diagnostic).toBe(true)
    expect(status, diagnostic).toBe(130)
    expect(JSON.parse(stdout).diagnostic.code).toBe('cancelled')
    expect(existsSync(output)).toBe(false)
  })
})
