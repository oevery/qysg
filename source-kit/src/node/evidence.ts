import type { Buffer } from 'node:buffer'
import type { Scenario } from './run.ts'
import type { ScenarioFile } from './samples.ts'
import { createHash } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { FIXTURES_DIR } from './paths.ts'
import { loadScenario, readScenario, responseHeadersForStorage, saveDirectory } from './samples.ts'

export class EvidenceError extends Error {
  constructor(readonly field: string) {
    super('材料格式、关联或独立预期不符合要求')
  }
}
const digest = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex')
const sha = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const knownTime = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value))
const contentNormalizations = ['remove-leading-aabook_readfile-and-all-whitespace', 'trim-lines-preserve-whitespace']
function requireEvidence(condition: unknown, field: string): asserts condition {
  if (!condition)
    throw new EvidenceError(field)
}
function json(file: string): any {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file)))
  }
  catch { throw new EvidenceError('evidence.json') }
}
function materialPath(root: string, file: unknown) {
  requireEvidence(typeof file === 'string' && !!file && !isAbsolute(file) && !file.includes('\\') && !file.split('/').some(part => part === '..' || part === '.' || part === ''), 'evidence.path')
  const path = realpathSync(join(root, file))
  const inside = relative(root, path)
  requireEvidence(inside !== '..' && !inside.startsWith(`..${sep}`), 'evidence.path')
  return path
}

interface Material {
  file: string
  kind: 'response' | 'dom' | 'derived' | 'observation' | 'scenario' | 'expected' | 'unknown'
  provenance: 'recorded' | 'historical' | 'synthetic' | 'unknown'
  sha256: string
  metadata?: { url: string | null, statusCode: number | null, charset: string | null, capturedAt: string | null }
}
export interface Manifest {
  version: 1
  kind: 'import'
  status: 'candidate'
  sourceId: string | null
  evidence: { version: 1, materials: Material[], scenarioFile: string | null, expectedFile: string | null, handoff: 'login' | 'verification' | null, transformations: string[] }
}
export interface ContentExpectation {
  version: 1
  sourceId: string
  operation: 'content'
  semanticLength: number
  semanticSha256: string
  paragraphCount: number
  oracle: { method: string, observedAt: string, normalization: string }
  responseSha256: Record<string, string>
}
export interface EvidenceReport {
  provenance: Scenario['provenance']
  requests: 'complete' | 'partial'
  expected: 'passed' | 'failed' | 'missing' | 'unsupported' | 'not-run'
  appExpected: EvidenceReport['expected']
  missing: string[]
  live: 'not-run'
  device: 'not-run'
}

function materialKind(method: string) {
  return method === 'webview'
    ? 'dom'
    : 'response'
}

function expectation(file: string | undefined, scenario: ScenarioFile, responseDirectory = dirname(file ?? '.'), responses?: Map<string, Buffer>) {
  const missing: string[] = []
  if (!file || !existsSync(file)) {
    return {
      missing: ['expected'],
      status: 'missing' as const,
    }
  }
  const data = json(file)
  requireEvidence(data?.version === 1 && data.sourceId === scenario.sourceId && data.operation === scenario.operation, 'evidence.identity')
  if (data.operation !== 'content') {
    return {
      missing: ['expected.operation'],
      status: 'unsupported' as const,
    }
  }
  requireEvidence(sha(data.semanticSha256) && Number.isInteger(data.semanticLength) && data.semanticLength >= 0 && Number.isInteger(data.paragraphCount) && data.paragraphCount > 0, 'evidence.expected')
  const files = scenario.exchanges.map(exchange => (exchange.response as typeof exchange.response & { file?: string }).file)
  if (!data.responseSha256 || typeof data.responseSha256 !== 'object' || Array.isArray(data.responseSha256)) {
    missing.push('expected.responses')
  }
  else {
    requireEvidence(Object.keys(data.responseSha256).every(name => files.includes(name)), 'evidence.responses')
    for (const name of files) {
      if (!name || !sha(data.responseSha256[name])) {
        missing.push('expected.responses')
      }
      else {
        const bytes = responses
          ? responses.get(name)
          : readFileSync(join(responseDirectory, name))
        if (!bytes)
          missing.push('expected.responses')
        else requireEvidence(digest(bytes) === data.responseSha256[name], 'evidence.responses')
      }
    }
  }
  const readerLines = data.oracle?.method === 'reader-dom-lines' && data.oracle.normalization === 'visible-reader-lines'
  if ((!readerLines && data.oracle?.method !== 'browser-accessibility-tree') || !knownTime(data.oracle?.observedAt))
    missing.push('expected.oracle')
  if (!readerLines && !contentNormalizations.includes(data.oracle?.normalization))
    missing.push('expected.normalization')
  if (missing.length) {
    return {
      missing: [
        ...new Set(missing),
      ],
      status: 'unsupported' as const,
    }
  }
  const value: ContentExpectation = {
    version: 1,
    sourceId: data.sourceId,
    operation: 'content',
    semanticLength: data.semanticLength,
    semanticSha256: data.semanticSha256,
    paragraphCount: data.paragraphCount,
    oracle: { method: data.oracle.method, observedAt: data.oracle.observedAt, normalization: data.oracle.normalization },
    responseSha256: data.responseSha256,
  }
  return { missing, status: 'ready' as const, value }
}

/** 独立预期只比较冻结事实，不调用站点解析器或生成新答案。 */
export function checkContentExpectation(value: unknown, expected: ContentExpectation) {
  requireEvidence(typeof value === 'string', 'evidence.content')
  const readerLines = expected.oracle.method === 'reader-dom-lines' && expected.oracle.normalization === 'visible-reader-lines'
  requireEvidence(readerLines || contentNormalizations.includes(expected.oracle.normalization), 'evidence.normalization')
  // 阅读页的可见正文不含 App 追加的章末动作。普通插图仍参与摘要。
  const visible = readerLines
    ? value.replace(/\r\n<img src="data:image\/svg\+xml;base64,[\w+/]+=*,\{"js":"qysgAction\([^"\r\n]+\)"\}" \/>$/, '').replace(/[\u200B\u200C\u2063]/g, '')
    : value
  const semantic = readerLines || expected.oracle.normalization === 'trim-lines-preserve-whitespace'
    ? visible.replace(/\r\n?/g, '\n').split('\n').map(line => line.trim()).join('\n').trim()
    : value.replace(/^aabook_readfile\s*/i, '').replace(/\s+/g, '')
  requireEvidence(semantic.length === expected.semanticLength && digest(semantic) === expected.semanticSha256 && value.split('\r\n\r\n').length === expected.paragraphCount, 'evidence.content')
}

export function scenarioEvidence(file: string, scenario: Scenario, expectedFile = file.replace(/\.scenario\.json$/, '.expected.json')): EvidenceReport & { expectation?: ContentExpectation } {
  const checked = expectation(expectedFile === file
    ? undefined
    : expectedFile, scenario)
  const metadata = (scenario as Scenario & { evidence?: { version: number, materials: Material[] } }).evidence
  if (metadata) {
    requireEvidence(metadata.version === 1 && Array.isArray(metadata.materials) && metadata.materials.length === scenario.exchanges.length, 'evidence.material')
    for (let index = 0; index < scenario.exchanges.length; index++) {
      const name = (scenario.exchanges[index].response as typeof scenario.exchanges[number]['response'] & { file?: string }).file
      const material = metadata.materials[index]
      requireEvidence(name && material?.file === name && material.kind === materialKind(scenario.exchanges[index].request.method) && [
        'recorded',
        'historical',
        'synthetic',
        'unknown',
      ].includes(material.provenance) && sha(material.sha256), 'evidence.material')
      requireEvidence(digest(readFileSync(join(dirname(file), name))) === material.sha256, 'evidence.hash')
    }
  }
  const complete = scenario.provenance === 'recorded' && (!metadata || metadata.materials.every(item => item.provenance === 'recorded')) && scenario.exchanges.length > 0 && scenario.exchanges.every(exchange => knownTime(exchange.capturedAt) && typeof exchange.charset === 'string' && !!exchange.charset)
  return {
    requests: complete ? 'complete' as const : 'partial' as const,
    provenance: scenario.provenance,
    expected: checked.status === 'ready'
      ? 'not-run' as const
      : checked.status,
    appExpected: checked.status === 'ready'
      ? 'not-run' as const
      : checked.status,
    missing: [
      ...(complete
        ? []
        : ['requests.recorded']),
      ...checked.missing,
    ],
    live: 'not-run' as const,
    device: 'not-run' as const,
    expectation: checked.value,
  }
}

function candidate(file: string) {
  const root = realpathSync(dirname(resolve(file)))
  const data = json(file)
  requireEvidence(data?.version === 1 && data.kind === 'import' && data.status === 'candidate' && data.evidence?.version === 1 && Array.isArray(data.evidence.materials), 'evidence.manifest')
  requireEvidence(data.sourceId == null || (typeof data.sourceId === 'string' && /^[a-z0-9]+$/i.test(data.sourceId) && data.sourceId.toLowerCase() !== 'all'), 'evidence.identity')
  requireEvidence(data.evidence.handoff == null || ['login', 'verification'].includes(data.evidence.handoff), 'evidence.handoff')
  requireEvidence(data.evidence.transformations == null || (Array.isArray(data.evidence.transformations) && data.evidence.transformations.every((value: unknown) => typeof value === 'string')), 'evidence.transformations')
  const bytes = new Map<string, Buffer>()
  const names = new Set<string>()
  const materials: Material[] = data.evidence.materials.map((item: Material) => {
    requireEvidence(item && [
      'response',
      'dom',
      'derived',
      'observation',
      'scenario',
      'expected',
      'unknown',
    ].includes(item.kind) && [
      'recorded',
      'historical',
      'synthetic',
      'unknown',
    ].includes(item.provenance) && sha(item.sha256), 'evidence.material')
    const path = materialPath(root, item.file)
    requireEvidence(item.file.toLowerCase() !== 'sample.json' && !names.has(item.file.toLowerCase()), 'evidence.path')
    const content = readFileSync(path)
    requireEvidence(digest(content) === item.sha256, 'evidence.hash')
    names.add(item.file.toLowerCase())
    bytes.set(item.file, content)
    let metadata: Material['metadata']
    if (item.metadata != null) {
      const value = item.metadata
      requireEvidence(typeof value === 'object' && !Array.isArray(value) && (value.url == null || typeof value.url === 'string') && (value.statusCode == null || (Number.isInteger(value.statusCode) && value.statusCode >= 100 && value.statusCode <= 599)) && (value.charset == null || typeof value.charset === 'string') && (value.capturedAt == null || knownTime(value.capturedAt)), 'evidence.metadata')
      metadata = {
        url: value.url ?? null,
        statusCode: value.statusCode ?? null,
        charset: value.charset ?? null,
        capturedAt: value.capturedAt ?? null,
      }
    }
    return {
      file: item.file,
      kind: item.kind,
      provenance: item.provenance,
      sha256: item.sha256,
      ...(metadata
        ? { metadata }
        : {}),
    }
  })
  const reference = (name: unknown) => {
    if (name == null)
      return null
    requireEvidence(typeof name === 'string' && bytes.has(name), 'evidence.reference')
    return name
  }
  const scenarioFile = reference(data.evidence.scenarioFile)
  const expectedFile = reference(data.evidence.expectedFile)
  const manifest: Manifest = {
    version: 1,
    kind: 'import',
    status: 'candidate',
    sourceId: data.sourceId ?? null,
    evidence: {
      version: 1,
      materials,
      scenarioFile,
      expectedFile,
      handoff: data.evidence.handoff ?? null,
      transformations: data.evidence.transformations ?? [],
    },
  }
  const missing: string[] = []
  let scenario: ScenarioFile | undefined
  let expected: ContentExpectation | undefined
  if (!scenarioFile) {
    missing.push('scenario')
  }
  else {
    scenario = readScenario(join(root, scenarioFile))
    requireEvidence(!manifest.sourceId || manifest.sourceId === scenario.sourceId, 'evidence.identity')
    requireEvidence(/^[a-z0-9]+$/i.test(scenario.sourceId) && scenario.sourceId.toLowerCase() !== 'all', 'evidence.identity')
    manifest.sourceId ??= scenario.sourceId
    const prior = (scenario as ScenarioFile & { evidence?: { version: number, materials: Material[] } }).evidence
    if (prior !== undefined)
      requireEvidence(prior?.version === 1 && Array.isArray(prior.materials) && prior.materials.length === scenario.exchanges.length, 'evidence.material')
    const responses = new Map<string, Buffer>()
    for (const [index, exchange] of scenario.exchanges.entries()) {
      const name = (exchange.response as typeof exchange.response & { file?: string }).file
      const input = name
        ? materials.find(item => item.file === relative(root, join(dirname(join(root, scenarioFile)), name)).split(sep).join('/'))
        : undefined
      if (!input || input.kind !== materialKind(exchange.request.method))
        missing.push('scenario.responses')
      else responses.set(name!, bytes.get(input.file)!)
      if (prior) {
        const previous = prior.materials[index]
        requireEvidence(previous?.file === name && previous.kind === materialKind(exchange.request.method) && sha(previous.sha256) && [
          'recorded',
          'historical',
          'synthetic',
          'unknown',
        ].includes(previous.provenance), 'evidence.material')
        if (input) {
          requireEvidence(previous.sha256 === input.sha256, 'evidence.hash')
          requireEvidence(previous.provenance === input.provenance, 'evidence.provenance')
        }
      }
      if (input?.provenance === 'synthetic')
        scenario.provenance = 'synthetic'
      else if (input && input.provenance !== 'recorded' && scenario.provenance === 'recorded')
        scenario.provenance = 'historical'
    }
    if (!scenario.exchanges.length)
      missing.push('scenario.responses')
    const checked = expectation(expectedFile
      ? join(root, expectedFile)
      : undefined, scenario, dirname(join(root, scenarioFile)), responses)
    missing.push(...checked.missing)
    expected = checked.value
  }
  if (!expectedFile && !missing.includes('expected'))
    missing.push('expected')
  return {
    root,
    manifest,
    bytes,
    scenario,
    expected,
    missing: [
      ...new Set(missing),
    ],
  }
}

/** 入口只接收 Agent 已整理的文件，不连接浏览器、读取会话或联网补数据。 */
export function importEvidence(file: string, outdir = join(FIXTURES_DIR, 'imports')) {
  const input = candidate(file)
  const path = saveDirectory(outdir, 'import', (dir) => {
    for (const [name, bytes] of input.bytes) {
      mkdirSync(dirname(join(dir, name)), { recursive: true })
      writeFileSync(join(dir, name), bytes)
    }
    writeFileSync(join(dir, 'sample.json'), JSON.stringify(input.manifest, null, 2))
  })
  return {
    version: 1,
    status: 'candidate',
    path,
    sourceId: input.manifest.sourceId,
    missing: input.missing,
    handoff: input.manifest.evidence.handoff,
  }
}

export function freezeFixture(file: string, name: string, options: { preview?: boolean, outdir?: string } = {}) {
  requireEvidence(typeof name === 'string' && /^[a-z0-9][a-z0-9-]*$/i.test(name), 'evidence.name')
  const input = candidate(file)
  if (input.missing.length || !input.scenario || !input.expected)
    return { version: 1, status: 'incomplete', missing: input.missing }
  loadScenario(join(input.root, input.manifest.evidence.scenarioFile!))
  const scenario = input.scenario
  const outdir = resolve(options.outdir ?? join(FIXTURES_DIR, scenario.sourceId))
  const responses = scenario.exchanges.map((exchange, index) => `${name}-response-${index + 1}.${exchange.response.file?.toLowerCase().endsWith('.json')
    ? 'json'
    : 'html'}`)
  const files = [...responses, `${name}.expected.json`, `${name}.scenario.json`]
  if (existsSync(outdir)) {
    const existing = readdirSync(outdir).map(file => file.toLowerCase())
    requireEvidence(files.every(file => !existing.includes(file.toLowerCase())), 'evidence.exists')
  }
  if (options.preview) {
    return {
      version: 1,
      status: 'preview',
      outdir,
      files,
    }
  }
  const origins = scenario.exchanges.map((exchange) => {
    const original = (exchange.response as typeof exchange.response & { file: string }).file
    const path = relative(input.root, join(input.root, dirname(input.manifest.evidence.scenarioFile!), original)).split(sep).join('/')
    return input.manifest.evidence.materials.find(item => item.file === path)!
  })
  const responseBytes = origins.map(origin => input.bytes.get(origin.file)!)
  const expected: ContentExpectation = {
    ...input.expected,
    responseSha256: Object.fromEntries(responseBytes.map((bytes, index) => [
      responses[index],
      digest(bytes),
    ])),
  }
  const materials = origins.map((origin, index) => ({
    file: responses[index],
    kind: origin.kind,
    provenance: origin.provenance,
    sha256: expected.responseSha256[responses[index]],
    origin: { file: origin.file, sha256: origin.sha256, metadata: origin.metadata },
  }))
  const stored = {
    version: 1,
    sourceId: scenario.sourceId,
    operation: scenario.operation,
    args: scenario.args,
    initialCache: scenario.initialCache,
    provenance: scenario.provenance,
    evidence: {
      version: 1,
      materials,
      handoff: input.manifest.evidence.handoff,
      transformations: input.manifest.evidence.transformations,
    },
    exchanges: scenario.exchanges.map(({ request, response, charset, capturedAt }, index) => ({
      request: {
        method: request.method,
        address: request.address,
        fingerprint: request.fingerprint,
        dynamicBody: request.dynamicBody,
      },
      charset,
      capturedAt,
      response: {
        method: response.method,
        body: response.body,
        statusCode: response.statusCode,
        statusMessage: response.statusMessage,
        headers: responseHeadersForStorage(response.headers),
        file: responses[index],
        fileEncoding: response.fileEncoding,
      },
    })),
  }
  const output: (string | Buffer)[] = [
    ...responseBytes,
    JSON.stringify(expected, null, 2),
    JSON.stringify(stored, null, 2),
  ]
  const created: string[] = []
  mkdirSync(outdir, { recursive: true })
  const staging = mkdtempSync(join(outdir, '.fixture-'))
  try {
    for (let index = 0; index < files.length; index++)
      writeFileSync(join(staging, files[index]), output[index])
    // 场景最后发布：默认发现不会消费响应或预期尚未写完的候选。
    for (const file of files) {
      const target = join(outdir, file)
      linkSync(join(staging, file), target)
      created.push(target)
    }
  }
  catch (error) {
    for (const path of created.reverse()) rmSync(path, { force: true })
    throw error
  }
  finally { rmSync(staging, { recursive: true, force: true }) }
  return {
    version: 1,
    status: 'created',
    path: join(outdir, `${name}.scenario.json`),
    files,
  }
}
