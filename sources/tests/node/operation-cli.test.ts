// @vitest-environment node

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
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
  return ['--import', 'tsx', ...preload ? ['--import', preload] : [], 'node_modules/@oevery/qysg-source-kit/bin/qysg.mjs', 'source', ...input]
}
function run(input: string[], preload?: string) {
  const result = spawnSync(process.execPath, args(input, preload), { cwd: root, encoding: 'utf8', timeout: 10000, input: '' })
  expect(result.error).toBeUndefined()
  expect(result.signal).toBeNull()
  return { status: result.status, json: JSON.parse(result.stdout), stderr: result.stderr }
}

describe('最小操作 CLI 的真实进程', () => {
  it('关闭 stdin 仍可离线回放或导入初始页面，stdout 为摘要 JSON', () => {
    const dir = sandbox()
    const url = 'https://aabook.xyz/book-6580.html'
    const file = join(dir, 'scenario.json')
    writeFileSync(file, JSON.stringify({ version: 1, sourceId: 'fqsk', operation: 'info', args: [url], provenance: 'synthetic', exchanges: [exchange('get', url, fixture('fqsk', 'info'))] }))
    const result = run(['replay', file])
    expect(result.status).toBe(0)
    expect(result.json).toMatchObject({ version: 1, status: 'success', sourceId: 'fqsk', operation: 'info', responseCount: 1 })
    expect(JSON.stringify(result.json)).not.toContain('时间可以停止')
    expect(result.stderr).toBe('')
    const mismatch = run(['run', 'fqsk', 'getBook', '{"bookUrl":"https://aabook.xyz/other"}', '--scenario', file])
    expect(mismatch.status).toBe(1)
    expect(mismatch.json.diagnostic).toMatchObject({ code: 'mismatch', field: 'scenario.input' })
    writeFileSync(file, JSON.stringify({ version: 1, sourceId: 'fqsk', operation: 'info', args: [url], provenance: 'synthetic', exchanges: [exchange('get', `${url}?mismatch`, fixture('fqsk', 'info'))] }))
    const mismatchRequest = run(['replay', file])
    expect(mismatchRequest.status).toBe(1)
    expect(mismatchRequest.json.diagnostic).toMatchObject({ code: 'mismatch', field: 'scenario.requests' })
    const page = join(dir, 'initial.html')
    writeFileSync(page, '<p>初始页面</p>')
    const imported = run(['import', page, '--outdir', join(dir, 'imports')])
    expect(imported.status).toBe(0)
    expect(imported.json.status).toBe('candidate')
    expect(JSON.parse(readFileSync(join(imported.json.path, 'sample.json'), 'utf8')).sourceId).toBeNull()
  })

  it('默认无网络、缺场景和无效输入都非零退出，不产生成功记录', () => {
    const offline = run(['run', 'fqsk', 'getBook', '{"bookUrl":"https://aabook.xyz/book-6580.html"}'])
    expect(offline.status).not.toBe(0)
    expect(offline.json.diagnostic.code).toBe('unsupported')
    const invalid = run(['run', 'fqsk', 'getBook', '{}'])
    expect(invalid.status).toBe(1)
    expect(invalid.json.diagnostic).toMatchObject({ code: 'operation', field: 'operation.input.bookUrl' })
    expect(invalid.stderr).not.toBe('')
    for (const input of ['[]', '{"extra":true}']) {
      const invalid = run(['run', 'fqsk', 'getDiscoveryEntries', input])
      expect(invalid.status).toBe(1)
      expect(invalid.json.diagnostic).toMatchObject({ code: 'operation', field: 'operation.input' })
    }
    const missing = run(['replay', join(sandbox(), 'missing.json')])
    expect(missing.status).toBe(1)
    expect(missing.json.diagnostic).toMatchObject({ code: 'io', field: 'scenario.file' })
    const unknown = run(['run', 'fqsk', 'info', '{}'])
    expect(unknown.status).toBe(1)
    expect(unknown.json.diagnostic).toMatchObject({ code: 'operation', field: 'cli.operation' })
  })

  it('超时后迟到的网络替身不写成功记录，进程仍非零退出', () => {
    const dir = sandbox()
    const preload = join(dir, 'network.mjs')
    writeFileSync(preload, 'globalThis.fetch = async () => new Promise(resolve => setTimeout(() => resolve(new Response("late")), 100));')
    const output = join(dir, 'records')
    const result = run(['run', 'fqsk', 'getBook', '{"bookUrl":"https://aabook.xyz/book-6580.html"}', '--network', '--record', '--outdir', output, '--request-ms', '20'], preload)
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
    const result = run(['run', 'fqsk', 'getBook', '{"bookUrl":"https://aabook.xyz/book-6580.html"}', '--network', '--record', '--outdir', output], preload)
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
    const child = spawn(process.execPath, args(['run', 'fqsk', 'getBook', '{"bookUrl":"https://aabook.xyz/book-6580.html"}', '--network', '--record', '--outdir', output], preload), { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    child.stdout.on('data', (data) => {
      stdout += String(data)
    })
    let sent = false
    child.stderr.on('data', (data) => {
      if (!sent && String(data).includes('WAITING')) {
        sent = true
        child.kill('SIGINT')
      }
    })
    const status = await new Promise<number | null>((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill('SIGKILL')
        reject(new Error('cancel process did not exit'))
      }, 8000)
      child.once('error', reject)
      child.once('exit', (code) => {
        clearTimeout(timer)
        resolve(code)
      })
    })
    expect(sent).toBe(true)
    expect(status).toBe(130)
    expect(JSON.parse(stdout).diagnostic.code).toBe('cancelled')
    expect(existsSync(output)).toBe(false)
  })
})
