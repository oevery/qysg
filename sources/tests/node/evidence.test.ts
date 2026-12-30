// @vitest-environment node

import type { Manifest } from '../../../source-kit/src/node/evidence'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineSource } from '@oevery/qysg-source-kit'
import { checkExpectation, loadScenario, replaySource, scenarioEvidence } from '@oevery/qysg-source-kit/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { freezeFixture, importEvidence } from '../../../source-kit/src/node/evidence'
import { recordOperation } from '../../../source-kit/src/node/samples'
import { integrationTimeout, runCli as run, runVerify } from '../../../source-kit/tests/node/process'
import { copyTestProject, exampleRoot, temporaryDirectories } from '../../../source-kit/tests/node/project'

const projects = temporaryDirectories('qysg-evidence-')
afterEach(() => {
  vi.restoreAllMocks()
  projects.cleanup()
})
const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex')
function sandbox() {
  const project = projects.create()
  copyTestProject(project, [
    'src',
    'tests/sources',
    'tests/seeds/fqsk.ts',
    'package.json',
    'tsconfig.json',
    'qysg.config.ts',
  ])
  mkdirSync(join(project, 'tests/fixtures'), { recursive: true })
  cpSync(join(exampleRoot, 'tests/fixtures/fqsk'), join(project, 'tests/fixtures/fqsk'), {
    recursive: true,
    filter: path => !path.includes('/recordings') && !path.includes('/imports'),
  })
  return project
}
function readManifest(file: string): Manifest {
  return JSON.parse(readFileSync(file, 'utf8'))
}

function candidate(project: string, partial = false) {
  const dir = join(project, partial ? 'external-partial' : 'external')
  mkdirSync(dir)
  const fixture = join(project, 'tests/fixtures/fqsk')
  const names = partial
    ? ['content-live-entry.html']
    : [
        'content-live-entry.html',
        'content-live-response.html',
        'content-live.scenario.json',
        'content-live.expected.json',
      ]
  for (const name of names) cpSync(join(fixture, name), join(dir, name))
  const evidence = {
    version: 1,
    materials: names.map(file => ({
      file,
      kind: file.endsWith('.html')
        ? 'response'
        : file.endsWith('.scenario.json')
          ? 'scenario'
          : 'expected',
      provenance: 'recorded',
      sha256: hash(readFileSync(join(dir, file))),
    })),
    scenarioFile: partial ? null : 'content-live.scenario.json',
    expectedFile: partial ? null : 'content-live.expected.json',
    handoff: partial ? 'verification' : null,
  }
  const file = join(dir, 'sample.json')
  writeFileSync(file, JSON.stringify({
    version: 1,
    kind: 'import',
    status: 'candidate',
    sourceId: partial ? null : 'fqsk',
    evidence,
  }))
  return { dir, file, evidence }
}

describe('agent 材料到独立证据 fixture', { timeout: integrationTimeout }, () => {
  it('零请求帮助可录制并冻结独立预期，严格证据仍缺网络实录', async () => {
    const project = projects.create()
    const source = defineSource({
      id: 'demo',
      name: '示例',
      url: 'https://example.com',
      operations: {
        getHelp: () => '使用说明',
      },
    })
    const { path } = await recordOperation(source, 'gethelp', [], project)
    expect(readdirSync(path!)).toEqual(['scenario.json'])
    const scenarioFile = 'scenario.json'
    const expectedFile = 'expected.json'
    const manifest = join(path!, 'sample.json')
    writeFileSync(join(path!, expectedFile), JSON.stringify({
      version: 1,
      sourceId: source.id,
      operation: 'gethelp',
      expected: '使用说明',
      oracle: { method: 'manual', observedAt: '2026-12-30T00:00:00Z' },
      responseSha256: {},
    }))
    const materials = [scenarioFile, expectedFile].map(file => ({
      file,
      kind: file === scenarioFile
        ? 'scenario'
        : 'expected',
      provenance: 'synthetic',
      sha256: hash(readFileSync(join(path!, file))),
    }))
    writeFileSync(manifest, JSON.stringify({
      version: 1,
      kind: 'import',
      status: 'candidate',
      evidence: {
        version: 1,
        materials,
        scenarioFile,
        expectedFile,
      },
    }))
    const outdir = join(project, 'frozen')
    const file = freezeFixture(manifest, 'help', { outdir }).path!
    expect(readdirSync(outdir).sort()).toEqual(['help.expected.json', 'help.scenario.json'])
    const scenario = loadScenario(file)
    const evidence = scenarioEvidence(file, scenario)
    expect(evidence).toMatchObject({
      provenance: 'synthetic',
      requests: 'partial',
      missing: ['requests.recorded'],
    })
    const result = await replaySource(source, scenario)
    expect(result.status).toBe('success')
    checkExpectation(result.data, evidence.expectation!)
  })

  it('冻结目录的字段预期后逐项核对，响应摘要与条目顺序分别生效', () => {
    const project = projects.create()
    const response = '独立采样'
    const scenario = {
      version: 1,
      sourceId: 'demo',
      operation: 'chapter',
      args: ['toc'],
      provenance: 'recorded',
      exchanges: [
        {
          request: {
            method: 'get',
            fingerprint: '1'.repeat(64),
          },
          response: {
            file: 'toc.html',
            method: 'get',
            statusCode: 200,
            headers: {},
          },
          capturedAt: '2026-12-30T01:00:00Z',
          charset: 'UTF-8',
        },
      ],
    }
    const expected = {
      version: 1,
      sourceId: 'demo',
      operation: 'chapter',
      expected: {
        count: 2,
        items: [
          { chapterId: 'a' },
          { chapterId: 'b' },
        ],
      },
      oracle: { method: 'manual', observedAt: '2026-12-30T01:00:00Z' },
      responseSha256: {
        'toc.html': hash(response),
      },
    }
    const materials = [
      ['toc.html', 'response', response],
      [
        'scenario.json',
        'scenario',
        JSON.stringify(scenario),
      ],
      [
        'expected.json',
        'expected',
        JSON.stringify(expected),
      ],
    ].map(([file, kind, text]) => {
      writeFileSync(join(project, file), text)
      return {
        file,
        kind,
        provenance: 'recorded',
        sha256: hash(text),
      }
    })
    const manifest = join(project, 'sample.json')
    writeFileSync(manifest, JSON.stringify({
      version: 1,
      kind: 'import',
      status: 'candidate',
      evidence: {
        version: 1,
        materials,
        scenarioFile: 'scenario.json',
        expectedFile: 'expected.json',
      },
    }))
    const file = freezeFixture(manifest, 'toc', {
      outdir: join(project, 'output'),
    }).path!
    const loaded = loadScenario(file)
    const evidence = scenarioEvidence(file, loaded)
    expect(evidence.requests).toBe('complete')
    const rows = [
      { chapterId: 'a', name: '第一章' },
      { chapterId: 'b', name: '第二章' },
    ]
    checkExpectation(rows, evidence.expectation!)
    expect(() => checkExpectation(rows.reverse(), evidence.expectation!)).toThrow(expect.objectContaining({ field: 'evidence.chapter.items[0]' }))
    writeFileSync(join(project, 'output/toc-response-1.html'), '内容变化')
    expect(() => scenarioEvidence(file, loaded)).toThrow(expect.objectContaining({ field: 'evidence.responses' }))
  })

  it('无源部分材料离线导入保留未知和认证交接，不能冻结成完整场景', () => {
    const project = sandbox()
    const input = candidate(project, true)
    const manifest = readManifest(input.file)
    manifest.evidence.materials[0].metadata = {
      url: 'https://example.com/page',
      statusCode: 200,
      charset: null,
      capturedAt: null,
    }
    writeFileSync(input.file, JSON.stringify(manifest))
    rmSync(join(project, 'src'), { recursive: true })
    const imported = run(project, [
      'import',
      input.file,
      '--format',
      'evidence',
      '--outdir',
      join(project, 'imports'),
    ])
    expect(imported.exit).toBe(0)
    expect(imported.report.status).toBe('candidate')
    expect(imported.report.missing).toEqual(expect.arrayContaining(['scenario', 'expected']))
    const saved = JSON.parse(readFileSync(join(imported.report.path, 'sample.json'), 'utf8'))
    expect(saved.sourceId).toBeNull()
    expect(saved.evidence.handoff).toBe('verification')
    expect(saved.evidence.materials[0].metadata).toEqual({
      url: 'https://example.com/page',
      statusCode: 200,
      charset: null,
      capturedAt: null,
    })
    expect(readFileSync(join(imported.report.path, 'content-live-entry.html'))).toEqual(readFileSync(join(input.dir, 'content-live-entry.html')))
    const frozen = run(project, [
      'fixture',
      join(imported.report.path, 'sample.json'),
      '--name',
      'partial',
      '--outdir',
      join(project, 'frozen'),
    ])
    expect(frozen.exit).toBe(1)
    expect(frozen.report.status).toBe('incomplete')
    expect(existsSync(join(project, 'frozen'))).toBe(false)
  })

  it('冻结动态取票和正文后，Node 与正式 HTML 均能按场景回放', () => {
    const project = sandbox()
    const dir = join(project, 'external')
    mkdirSync(dir)
    const scenarioFile = 'content-live.scenario.json'
    const expectedFile = 'content-live.expected.json'
    const materials = [
      scenarioFile,
      expectedFile,
      'reader-ticket.json',
      'content-live-response.json',
    ].map((file) => {
      const bytes = readFileSync(join(exampleRoot, 'tests/fixtures/alicesw', file))
      writeFileSync(join(dir, file), bytes)
      const kind = file === scenarioFile
        ? 'scenario'
        : file === expectedFile
          ? 'expected'
          : 'response'
      return {
        file,
        kind,
        provenance: 'recorded',
        sha256: hash(bytes),
      }
    })
    const input = join(dir, 'sample.json')
    const evidence = {
      version: 1,
      scenarioFile,
      expectedFile,
      materials,
      handoff: null,
    }
    writeFileSync(input, JSON.stringify({
      version: 1,
      sourceId: 'alicesw',
      kind: 'import',
      status: 'candidate',
      evidence,
    }))
    const frozen = run(project, [
      'fixture',
      input,
      '--name',
      'reader',
      '--outdir',
      join(project, 'frozen'),
    ])
    expect(frozen.exit).toBe(0)
    const verified = runVerify(project, [
      'alicesw',
      '--scenario',
      frozen.report.path,
      '--require-evidence',
    ])
    expect(verified.report.runs[0].evidence).toMatchObject({ expected: 'passed', appExpected: 'passed' })
  })

  it('预览不写盘，完整两响应独占冻结后可严格回放，重复和大小写冲突不覆盖', () => {
    const project = sandbox()
    const input = candidate(project)
    const output = join(project, 'frozen')
    const args = [
      'fixture',
      input.file,
      '--name',
      'chapter',
      '--outdir',
      output,
    ]
    expect(run(project, [...args, '--preview']).report.status).toBe('preview')
    expect(existsSync(output)).toBe(false)
    const created = run(project, args)
    expect(created.exit).toBe(0)
    expect(created.report.status).toBe('created')
    const frozen = join(output, 'chapter.scenario.json')
    const replay = run(project, ['replay', frozen])
    expect(replay.exit).toBe(0)
    expect(replay.report.responseCount).toBe(2)
    const original = hash(readFileSync(frozen))
    for (const name of ['chapter', 'CHAPTER']) {
      expect(() => freezeFixture(input.file, name, { outdir: output }))
        .toThrowError(expect.objectContaining({ field: 'evidence.exists' }))
    }
    expect(hash(readFileSync(frozen))).toBe(original)
    const expected = JSON.parse(readFileSync(join(output, 'chapter.expected.json'), 'utf8'))
    for (const [file, digest] of Object.entries(expected.responseSha256)) expect(hash(readFileSync(join(output, file)))).toBe(digest)
  })

  it('摘要篡改、路径逃逸和源身份冲突均被拒绝，原输入保持不变', () => {
    const project = sandbox()
    const input = candidate(project)
    const original = readFileSync(input.file, 'utf8')
    for (const variant of ['hash', 'path', 'identity']) {
      const manifest = JSON.parse(original)
      if (variant === 'hash')
        manifest.evidence.materials[0].sha256 = '0'.repeat(64)
      if (variant === 'path')
        manifest.evidence.materials[0].file = '../package.json'
      if (variant === 'identity')
        manifest.sourceId = 'other'
      writeFileSync(input.file, JSON.stringify(manifest))
      expect(() => importEvidence(input.file, join(project, 'imports')))
        .toThrowError(expect.objectContaining({
          field: expect.stringMatching(/^evidence\./),
        }))
      expect(existsSync(join(project, 'imports'))).toBe(false)
    }
    expect(hash(readFileSync(join(input.dir, 'content-live-entry.html')))).toBe(input.evidence.materials[0].sha256)
  })

  it('显式真实证据验证通过，错误预期即使源测试和 App/Node 一致也失败', () => {
    const project = sandbox()
    const original = join(project, 'tests/fixtures/fqsk/content-live.scenario.json')
    const file = join(project, 'tests/fixtures/fqsk/tampered.scenario.json')
    cpSync(original, file)
    cpSync(original.replace('.scenario.json', '.expected.json'), file.replace('.scenario.json', '.expected.json'))
    const args = [
      'fqsk',
      '--scenario',
      file,
      '--require-evidence',
    ]
    const expectedFile = file.replace('.scenario.json', '.expected.json')
    const originalExpected = readFileSync(expectedFile, 'utf8')
    const expected = JSON.parse(readFileSync(expectedFile, 'utf8'))
    expected.semanticSha256 = '0'.repeat(64)
    writeFileSync(expectedFile, JSON.stringify(expected))
    const rejected = runVerify(project, args.slice(0, -1))
    expect(rejected.exit).toBe(1)
    expect(rejected.report.status).toBe('failed')
    expect(rejected.report.checks.find(check => check.name === 'source-tests')?.status).toBe('passed')
    expect(rejected.report.checks.some(check => check.diagnostic?.field === 'evidence.content')).toBe(true)
    expect(rejected.report.checks.find(check => check.name === 'app')?.status).toBe('failed')
    expect(rejected.report.runs[0].evidence?.appExpected).toBe('failed')
    writeFileSync(expectedFile, originalExpected)
    const accepted = runVerify(project, args)
    expect(accepted.exit).toBe(0)
    expect(accepted.report.runs[0].evidence).toMatchObject({
      requests: 'complete',
      expected: 'passed',
      appExpected: 'passed',
      live: 'not-run',
      device: 'not-run',
    })
  })

  it('默认历史场景保持本地通过，要求证据时缺项 incomplete，不能暗中只选完整场景', () => {
    const project = sandbox()
    const plain = runVerify(project, ['fqsk'])
    expect(plain.exit).toBe(0)
    const expectedFiles = ['content-live-462751.scenario.json', 'content-live.scenario.json', 'info.scenario.json']
      .map(file => join('tests', 'fixtures', 'fqsk', file))
    expect(plain.report.runs.map(item => item.file)).toEqual(expectedFiles)
    expect(plain.report.checks.filter(check => check.name.startsWith('replay:')).map(check => check.scenario)).toEqual(expectedFiles)
    const strict = runVerify(project, ['fqsk', '--require-evidence'])
    expect(strict.exit).toBe(1)
    expect(strict.report.status).toBe('incomplete')
    expect(strict.report.runs.map(item => item.file)).toEqual(expectedFiles)
    const historical = strict.report.runs.find(item => item.operation === 'info')
    expect(historical?.evidence?.requests).toBe('partial')
    expect(historical?.evidence?.expected).toBe('missing')
    expect(strict.report.checks.filter(check => !check.name.startsWith('evidence:')).every(check => check.status === 'passed')).toBe(true)
  })

  it('符号链接逃逸、文件别名和已更新清单的响应篡改仍被拒绝', () => {
    const project = sandbox()
    const input = candidate(project)
    const original = readManifest(input.file)
    symlinkSync(join(project, 'tests/fixtures/fqsk/content-live-entry.html'), join(input.dir, 'escape.html'))
    for (const file of ['escape.html', './content-live-entry.html']) {
      const manifest = structuredClone(original)
      manifest.evidence.materials[0].file = file
      writeFileSync(input.file, JSON.stringify(manifest))
      expect(() => importEvidence(input.file, join(project, 'imports')))
        .toThrowError(expect.objectContaining({ field: 'evidence.path' }))
    }
    writeFileSync(join(input.dir, 'content-live-entry.html'), '<p>被替换的响应</p>')
    original.evidence.materials[0].sha256 = hash(readFileSync(join(input.dir, 'content-live-entry.html')))
    writeFileSync(input.file, JSON.stringify(original))
    expect(() => importEvidence(input.file, join(project, 'imports')))
      .toThrowError(expect.objectContaining({ field: 'evidence.responses' }))
  })

  it('冻结保存原始响应字节，不以解码后的文本重新生成输入', () => {
    const project = sandbox()
    const input = candidate(project)
    const response = join(input.dir, 'content-live-entry.html')
    writeFileSync(response, `\uFEFF${readFileSync(response, 'utf8')}`)
    const manifest = readManifest(input.file)
    manifest.evidence.materials[0].sha256 = hash(readFileSync(response))
    const expectedFile = join(input.dir, 'content-live.expected.json')
    const expected = JSON.parse(readFileSync(expectedFile, 'utf8'))
    expected.responseSha256['content-live-entry.html'] = manifest.evidence.materials[0].sha256
    writeFileSync(expectedFile, JSON.stringify(expected))
    manifest.evidence.materials.find(item => item.kind === 'expected')!.sha256 = hash(readFileSync(expectedFile))
    writeFileSync(input.file, JSON.stringify(manifest))
    const output = join(project, 'frozen')
    expect(freezeFixture(input.file, 'bytes', { outdir: output }).status).toBe('created')
    expect(readFileSync(join(output, 'bytes-response-1.html'))).toEqual(readFileSync(response))
  })

  it('发布中途失败清理本次文件，旧样本与候选保留且无可发现半成品', () => {
    const project = sandbox()
    const input = candidate(project)
    const output = join(project, 'frozen')
    mkdirSync(output)
    writeFileSync(join(output, 'old.html'), '旧样本')
    const preload = join(project, 'fault.mjs')
    const marker = join(project, 'fault-reached')
    writeFileSync(preload, [
      'import fs from "node:fs";',
      'import { syncBuiltinESMExports } from "node:module";',
      'const link = fs.linkSync;',
      'fs.linkSync = function(from, to) {',
      '  if (String(to).endsWith("/chapter-response-2.html")) {',
      '    if (!fs.existsSync(String(to).replace("response-2", "response-1"))) throw new Error("未到达部分发布边界");',
      `    fs.writeFileSync(${JSON.stringify(marker)}, "observed");`,
      '    const error = new Error("注入文件故障"); error.code = "EACCES"; throw error;',
      '  }',
      '  return link.apply(this, arguments);',
      '}; syncBuiltinESMExports();',
    ].join('\n'))
    const failed = run(project, [
      'fixture',
      input.file,
      '--name',
      'chapter',
      '--outdir',
      output,
    ], { preload })
    expect(readFileSync(marker, 'utf8')).toBe('observed')
    expect(failed.exit).toBe(1)
    expect(failed.report.diagnostic.code).toBe('io')
    expect(readdirSync(output)).toEqual(['old.html'])
    expect(readFileSync(join(output, 'old.html'), 'utf8')).toBe('旧样本')
    expect(hash(readFileSync(join(input.dir, 'content-live-entry.html')))).toBe(input.evidence.materials[0].sha256)
  })

  it('混合来源与认证交接随冻结保留，已知凭据头不进入正式场景', () => {
    const project = sandbox()
    const input = candidate(project)
    const scenarioFile = join(input.dir, 'content-live.scenario.json')
    const scenario = JSON.parse(readFileSync(scenarioFile, 'utf8'))
    scenario.exchanges[0].response.headers.Cookie = ['fixture-private-cookie']
    scenario.exchanges[0].response.headers.Authorization = ['fixture-private-auth']
    scenario.exchanges[0].response.headers['sEt-CoOkIe'] = ['fixture-private-set-cookie']
    scenario.exchanges[0].response.headers['PROXY-AUTHORIZATION'] = ['fixture-private-proxy-auth']
    writeFileSync(scenarioFile, JSON.stringify(scenario))
    const manifest = readManifest(input.file)
    manifest.evidence.materials.find(item => item.kind === 'scenario')!.sha256 = hash(readFileSync(scenarioFile))
    manifest.evidence.materials[1].provenance = 'synthetic'
    manifest.evidence.handoff = 'login'
    manifest.evidence.transformations = ['认证头仅作合成故障输入']
    writeFileSync(input.file, JSON.stringify(manifest))
    const output = join(project, 'frozen')
    const frozen = run(project, [
      'fixture',
      input.file,
      '--name',
      'mixed',
      '--outdir',
      output,
    ])
    expect(frozen.exit).toBe(0)
    const text = readFileSync(frozen.report.path, 'utf8')
    expect(text).not.toContain('fixture-private')
    const saved: { provenance: string, evidence: Manifest['evidence'] } = JSON.parse(text)
    expect(saved.provenance).toBe('synthetic')
    expect(saved.evidence).toMatchObject({
      handoff: 'login',
      transformations: ['认证头仅作合成故障输入'],
    })
    expect(saved.evidence.materials.map(item => item.provenance)).toEqual(['recorded', 'synthetic'])
    const checked = runVerify(project, [
      'fqsk',
      '--scenario',
      frozen.report.path,
      '--require-evidence',
    ])
    expect(checked.exit).toBe(1)
    expect(checked.report.status).toBe('incomplete')
    expect(checked.report.runs[0].evidence).toMatchObject({
      provenance: 'synthetic',
      requests: 'partial',
      expected: 'passed',
      appExpected: 'passed',
    })
  })

  it('缺独立预期和未知规范化可保留候选但不能冻结', () => {
    const project = sandbox()
    const input = candidate(project)
    const original = readManifest(input.file)
    const missing = structuredClone(original)
    missing.evidence.expectedFile = null
    writeFileSync(input.file, JSON.stringify(missing))
    const imported = run(project, [
      'import',
      input.file,
      '--format',
      'evidence',
    ])
    expect(imported.report.missing).toContain('expected')
    expect(run(project, [
      'fixture',
      join(imported.report.path, 'sample.json'),
      '--name',
      'missing',
    ]).report.status).toBe('incomplete')
    const expectedFile = join(input.dir, 'content-live.expected.json')
    const expected = JSON.parse(readFileSync(expectedFile, 'utf8'))
    expected.oracle.normalization = 'unknown-v2'
    writeFileSync(expectedFile, JSON.stringify(expected))
    original.evidence.materials.find(item => item.kind === 'expected')!.sha256 = hash(readFileSync(expectedFile))
    writeFileSync(input.file, JSON.stringify(original))
    const unsupported = run(project, [
      'fixture',
      input.file,
      '--name',
      'unsupported',
      '--preview',
    ])
    expect(unsupported.exit).toBe(1)
    expect(unsupported.report.missing).toContain('expected.normalization')
  })

  it('已有逐响应来源与外层清单冲突时拒绝冻结，不静默升级真实证据', () => {
    const project = sandbox()
    const input = candidate(project)
    const scenarioFile = join(input.dir, 'content-live.scenario.json')
    const original: { exchanges: { response: { file: string } }[], evidence?: unknown } = JSON.parse(readFileSync(scenarioFile, 'utf8'))
    const manifest = readManifest(input.file)
    for (const provenance of ['historical', 'synthetic', 'unknown']) {
      const scenario = structuredClone(original)
      scenario.evidence = {
        version: 1,
        materials: scenario.exchanges.map((exchange, index) => ({
          file: exchange.response.file,
          kind: 'response',
          provenance: index === 0
            ? provenance
            : 'recorded',
          sha256: hash(readFileSync(join(input.dir, exchange.response.file))),
        })),
      }
      writeFileSync(scenarioFile, JSON.stringify(scenario))
      manifest.evidence.materials.find(item => item.kind === 'scenario')!.sha256 = hash(readFileSync(scenarioFile))
      writeFileSync(input.file, JSON.stringify(manifest))
      const output = join(project, `conflict-${provenance}`)
      expect(() => freezeFixture(input.file, 'conflict', { outdir: output }))
        .toThrowError(expect.objectContaining({ field: 'evidence.provenance' }))
      expect(existsSync(output)).toBe(false)
      expect(hash(readFileSync(join(input.dir, 'content-live-entry.html')))).toBe(input.evidence.materials[0].sha256)
    }
    const matching = JSON.parse(readFileSync(scenarioFile, 'utf8'))
    matching.evidence.materials[0].provenance = 'historical'
    writeFileSync(scenarioFile, JSON.stringify(matching))
    manifest.evidence.materials[0].provenance = 'historical'
    manifest.evidence.materials.find(item => item.kind === 'scenario')!.sha256 = hash(readFileSync(scenarioFile))
    writeFileSync(input.file, JSON.stringify(manifest))
    const frozen = run(project, [
      'fixture',
      input.file,
      '--name',
      'matching',
      '--outdir',
      join(project, 'matching'),
    ])
    expect(frozen.exit).toBe(0)
    const verified = runVerify(project, [
      'fqsk',
      '--scenario',
      frozen.report.path,
      '--require-evidence',
    ])
    expect(verified.exit).toBe(1)
    expect(verified.report.status).toBe('incomplete')
    expect(verified.report.runs[0].evidence).toMatchObject({
      provenance: 'historical',
      requests: 'partial',
      expected: 'passed',
      appExpected: 'passed',
    })
  })

  it('已有场景缺后续响应仍可导入，补齐后冻结且损坏的已取得材料不能蒙混', () => {
    const project = sandbox()
    const input = candidate(project)
    const responseFile = 'content-live-response.html'
    const response = readFileSync(join(input.dir, responseFile))
    const manifest = readManifest(input.file)
    const material = manifest.evidence.materials.find(item => item.file === responseFile)
    manifest.evidence.materials = manifest.evidence.materials.filter(item => item.file !== responseFile)
    writeFileSync(input.file, JSON.stringify(manifest))
    rmSync(join(input.dir, responseFile))
    const imported = run(project, [
      'import',
      input.file,
      '--format',
      'evidence',
      '--outdir',
      join(project, 'imports'),
    ])
    expect(imported.exit).toBe(0)
    expect(imported.report.status).toBe('candidate')
    expect(imported.report.missing).toContain('scenario.responses')
    expect(existsSync(join(imported.report.path, 'content-live.scenario.json'))).toBe(true)
    expect(existsSync(join(imported.report.path, responseFile))).toBe(false)
    const savedFile = join(imported.report.path, 'sample.json')
    const output = join(project, 'frozen')
    expect(run(project, [
      'fixture',
      savedFile,
      '--name',
      'partial',
      '--outdir',
      output,
    ]).report.status).toBe('incomplete')
    expect(existsSync(output)).toBe(false)
    const expectedFile = join(input.dir, 'content-live.expected.json')
    const expected = JSON.parse(readFileSync(expectedFile, 'utf8'))
    expected.responseSha256['content-live-entry.html'] = '0'.repeat(64)
    writeFileSync(expectedFile, JSON.stringify(expected))
    manifest.evidence.materials.find(item => item.kind === 'expected')!.sha256 = hash(readFileSync(expectedFile))
    writeFileSync(input.file, JSON.stringify(manifest))
    const rejected = run(project, [
      'import',
      input.file,
      '--format',
      'evidence',
    ])
    expect(rejected.exit).toBe(1)
    expect(rejected.report.diagnostic.field).toBe('evidence.responses')
    const saved = JSON.parse(readFileSync(savedFile, 'utf8'))
    saved.evidence.materials.push(material)
    writeFileSync(join(imported.report.path, responseFile), response)
    writeFileSync(savedFile, JSON.stringify(saved))
    const frozen = run(project, [
      'fixture',
      savedFile,
      '--name',
      'complete',
      '--outdir',
      output,
    ])
    expect(frozen.exit).toBe(0)
    expect(runVerify(project, [
      'fqsk',
      '--scenario',
      frozen.report.path,
      '--require-evidence',
    ]).report.status).toBe('passed')
  })

  it('已知 GBK 原始字节可冻结并回放，重新录制和旧 UTF-8 快照不按 HTTP 字符集误解码', () => {
    const project = sandbox()
    const input = candidate(project)
    const responseFile = 'content-live-entry.html'
    const response = Buffer.concat([
      Buffer.from('<div id="chapter_content"><p>'),
      Buffer.from([0xCE, 0xD2, 0xB5, 0xC4]),
      Buffer.from('</p></div>'),
    ])
    writeFileSync(join(input.dir, responseFile), response)
    const scenarioFile = join(input.dir, 'content-live.scenario.json')
    const scenario = JSON.parse(readFileSync(scenarioFile, 'utf8'))
    scenario.exchanges = [scenario.exchanges[0]]
    scenario.provenance = 'synthetic'
    scenario.exchanges[0].charset = 'gbk'
    Object.assign(scenario.exchanges[0].response, {
      charset: 'gbk',
      fileEncoding: 'gbk',
      body: response.toString('base64'),
      headers: {
        'content-type': ['text/html; charset=gbk'],
      },
    })
    writeFileSync(scenarioFile, JSON.stringify(scenario))
    const expectedFile = join(input.dir, 'content-live.expected.json')
    const expected = JSON.parse(readFileSync(expectedFile, 'utf8'))
    Object.assign(expected, {
      semanticLength: 2,
      semanticSha256: hash('我的'),
      paragraphCount: 1,
      responseSha256: {
        [responseFile]: hash(response),
      },
    })
    writeFileSync(expectedFile, JSON.stringify(expected))
    const manifest = readManifest(input.file)
    manifest.evidence.materials = manifest.evidence.materials.filter(item => item.file !== 'content-live-response.html')
    for (const item of manifest.evidence.materials) {
      item.sha256 = hash(readFileSync(join(input.dir, item.file)))
      item.provenance = 'synthetic'
    }
    writeFileSync(input.file, JSON.stringify(manifest))
    const imported = run(project, [
      'import',
      input.file,
      '--format',
      'evidence',
      '--outdir',
      join(project, 'imports'),
    ])
    expect(imported.exit).toBe(0)
    const frozen = run(project, [
      'fixture',
      join(imported.report.path, 'sample.json'),
      '--name',
      'gbk',
      '--outdir',
      join(project, 'frozen'),
    ])
    expect(frozen.exit).toBe(0)
    expect(readFileSync(join(project, 'frozen/gbk-response-1.html'))).toEqual(response)
    const operation = [
      'run',
      'fqsk',
      'getContent',
      '{"chapterId":"https://aabook.xyz/read-462749.html"}',
      '--scenario',
      frozen.report.path,
      '--details',
    ]
    expect(run(project, operation).report.data).toBe('我的')
    const verified = runVerify(project, [
      'fqsk',
      '--scenario',
      frozen.report.path,
    ])
    expect(verified.exit).toBe(0)
    expect(verified.report.runs[0].evidence).toMatchObject({ expected: 'passed', appExpected: 'passed' })
    const recorded = run(project, [
      ...operation,
      '--record',
      '--outdir',
      join(project, 'records'),
    ])
    expect(recorded.exit).toBe(0)
    const recordedFile = join(recorded.report.path, 'scenario.json')
    const replay = ['replay', recordedFile, '--details']
    expect(run(project, replay).report.data).toBe('我的')
    const legacy = JSON.parse(readFileSync(recordedFile, 'utf8'))
    expect(legacy.exchanges[0].charset).toBe('gbk')
    delete legacy.exchanges[0].response.fileEncoding
    writeFileSync(recordedFile, JSON.stringify(legacy))
    expect(run(project, replay).report.data).toBe('我的')
    expect(readFileSync(join(project, 'frozen/gbk-response-1.html'))).toEqual(response)
  })

  it('普通正文规范化保留词间空格和协议同名文本，Node 与正式 HTML 独立拒绝错误预期', () => {
    const project = sandbox()
    const input = candidate(project)
    const responseFile = 'content-live-entry.html'
    const response = '<div id="chapter_content"><p>aabook_readfile stays literal</p><p>Hello world</p></div>'
    writeFileSync(join(input.dir, responseFile), response)
    const scenarioFile = join(input.dir, 'content-live.scenario.json')
    const scenario = JSON.parse(readFileSync(scenarioFile, 'utf8'))
    scenario.exchanges = [scenario.exchanges[0]]
    scenario.provenance = 'synthetic'
    Object.assign(scenario.exchanges[0].response, {
      body: Buffer.from(response).toString('base64'),
      fileEncoding: 'utf-8',
    })
    writeFileSync(scenarioFile, JSON.stringify(scenario))
    const expectedFile = join(input.dir, 'content-live.expected.json')
    const expected = JSON.parse(readFileSync(expectedFile, 'utf8'))
    const semantic = 'aabook_readfile stays literal\n\nHello world'
    Object.assign(expected, {
      semanticLength: semantic.length,
      semanticSha256: hash(semantic),
      paragraphCount: 2,
      responseSha256: {
        [responseFile]: hash(response),
      },
    })
    expected.oracle.normalization = 'trim-lines-preserve-whitespace'
    writeFileSync(expectedFile, JSON.stringify(expected))
    const manifest = readManifest(input.file)
    manifest.evidence.materials = manifest.evidence.materials.filter(item => item.file !== 'content-live-response.html')
    for (const item of manifest.evidence.materials) {
      item.sha256 = hash(readFileSync(join(input.dir, item.file)))
      item.provenance = 'synthetic'
    }
    writeFileSync(input.file, JSON.stringify(manifest))
    const frozen = run(project, [
      'fixture',
      input.file,
      '--name',
      'plain',
      '--outdir',
      join(project, 'frozen'),
    ])
    expect(frozen.exit).toBe(0)
    const args = [
      'fqsk',
      '--scenario',
      frozen.report.path,
    ]
    const accepted = runVerify(project, args)
    expect(accepted.exit).toBe(0)
    expect(accepted.report.runs[0].evidence).toMatchObject({ expected: 'passed', appExpected: 'passed' })
    const frozenExpected = frozen.report.path.replace('.scenario.json', '.expected.json')
    const wrong = JSON.parse(readFileSync(frozenExpected, 'utf8'))
    const lostSpace = 'aabook_readfile stays literal\n\nHelloworld'
    Object.assign(wrong, {
      semanticLength: lostSpace.length,
      semanticSha256: hash(lostSpace),
    })
    writeFileSync(frozenExpected, JSON.stringify(wrong))
    const rejected = runVerify(project, args)
    expect(rejected.exit).toBe(1)
    expect(rejected.report.runs[0].evidence).toMatchObject({ expected: 'failed', appExpected: 'failed' })
    wrong.oracle.normalization = 'unknown'
    writeFileSync(frozenExpected, JSON.stringify(wrong))
    const unsupported = runVerify(project, [...args, '--require-evidence'])
    expect(unsupported.exit).toBe(1)
    expect(unsupported.report.status).toBe('incomplete')
    expect(unsupported.report.runs[0].evidence?.missing).toContain('expected.normalization')
  })

  it('无源部分材料补齐后生成 TODO 骨架，同一冻结输入定位并修复正文污染', () => {
    const project = sandbox()
    const entry = join(project, 'src/fqsk/index.ts')
    rmSync(join(project, 'src'), { recursive: true })
    const partial = candidate(project, true)
    const partialResult = run(project, [
      'import',
      partial.file,
      '--format',
      'evidence',
    ])
    expect(partialResult.report.missing).toContain('scenario')
    const full = candidate(project)
    const fullResult = run(project, [
      'import',
      full.file,
      '--format',
      'evidence',
    ])
    const frozen = run(project, [
      'fixture',
      join(fullResult.report.path, 'sample.json'),
      '--name',
      'workflow',
    ])
    expect(frozen.exit).toBe(0)
    expect(existsSync(join(project, 'src/fqsk.ts'))).toBe(false)
    expect(run(project, [
      'new',
      'fqsk',
      '--name',
      '隔离示例',
      '--url',
      'https://aabook.xyz',
      '--no-find',
    ]).exit).toBe(0)
    const operation = ['replay', frozen.report.path]
    const todo = run(project, operation)
    expect(todo.exit).toBe(1)
    expect(todo.report.diagnostic.field).toBe('implementation.todo')
    rmSync(join(project, 'src/fqsk.ts'))
    for (const dir of ['src/fqsk', 'src/shared'])
      cpSync(join(exampleRoot, dir), join(project, dir), { recursive: true })
    const workingSource = readFileSync(entry, 'utf8')
    writeFileSync(join(project, 'src/fqsk/reference.ts'), workingSource)
    writeFileSync(entry, `import { defineSource } from '@oevery/qysg-source-kit'
import reference from './reference'
export default defineSource({
  ...reference,
  operations: {
    ...reference.operations,
    async getContent(ctx, input) {
      return (await reference.operations.getContent!(ctx, input)) + '\\r\\n\\r\\n合成污染正文。'
    },
  },
})
`)
    const args = [
      'fqsk',
      '--scenario',
      frozen.report.path,
      '--require-evidence',
    ]
    const failed = runVerify(project, args)
    expect(failed.report.checks.some(check => check.diagnostic?.field === 'evidence.content')).toBe(true)
    expect(failed.report.runs[0].evidence).toMatchObject({ expected: 'failed', appExpected: 'failed' })
    writeFileSync(entry, workingSource)
    rmSync(join(project, 'src/fqsk/reference.ts'))
    expect(runVerify(project, args).report.status).toBe('passed')
    expect(hash(readFileSync(join(full.dir, 'content-live-entry.html')))).toBe(full.evidence.materials[0].sha256)
    expect(JSON.parse(readFileSync(join(partialResult.report.path, 'sample.json'), 'utf8')).evidence.scenarioFile).toBeNull()
  })
})
