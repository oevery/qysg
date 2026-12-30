import type { SourceDefinition } from '../types/index.ts'
import type { Exchange, Operation, RunOptions, RunResult, Scenario } from './run.ts'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import process from 'node:process'
import { APP_OPERATIONS } from '../app/protocol.ts'
import { SourceError } from '../core/errors.ts'
import { isReadOperation, scenarioInputs } from './operation-input.ts'
import { FIXTURES_DIR } from './paths.ts'
import { runOperation } from './run.ts'

export function saveDirectory(root: string, prefix: string, write: (dir: string) => void) {
  mkdirSync(root, { recursive: true })
  const staging = mkdtempSync(join(root, '.sample-'))
  const target = join(root, `${prefix}-${randomUUID()}`)
  try {
    write(staging)
    renameSync(staging, target)
    return target
  }
  finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

export interface ImportMetadata {
  sourceId?: string
  url?: string
  statusCode?: number
  charset?: string
  capturedAt?: string
}

/** 只导入已有文件；未知采集信息保持 null，不要求源已存在。 */
export function importSample(file: string, outputDir = join(FIXTURES_DIR, 'imports'), metadata: ImportMetadata = {}) {
  const bytes = readFileSync(file)
  return saveDirectory(outputDir, 'import', (dir) => {
    writeFileSync(join(dir, 'response.html'), bytes)
    writeFileSync(join(dir, 'sample.json'), JSON.stringify({
      version: 1,
      kind: 'import',
      status: 'candidate',
      sourceId: metadata.sourceId ?? null,
      url: metadata.url ?? null,
      statusCode: metadata.statusCode ?? null,
      charset: metadata.charset ?? null,
      capturedAt: metadata.capturedAt ?? null,
      responseFile: 'response.html',
      request: null,
    }, null, 2))
  })
}

/** 录制和冻结共用的已知凭据头排除规则；不检查正文中的秘密。 */
export function responseHeadersForStorage(headers: Exchange['response']['headers']) {
  return Object.fromEntries(Object.entries(headers).filter(([key]) => !/^(?:set-cookie|cookie|authorization|proxy-authorization)$/i.test(key)))
}

export function allowsEmptyExchanges(operation: Operation) {
  return operation === 'getfinds' || operation === 'gethelp'
}

function saveRun(result: RunResult, args: unknown[], outputDir: string, options: RunOptions): string | undefined {
  const local = result.exchanges.length === 0
  if (local && (result.status === 'failed' || result.requests.length > 0 || !allowsEmptyExchanges(result.operation)))
    return undefined
  const provenance = local
    ? 'synthetic'
    : options.scenario?.provenance ?? (options.transport ? 'synthetic' : 'recorded')
  return saveDirectory(outputDir, result.status === 'failed'
    ? 'candidate'
    : 'recording', (dir) => {
    const exchanges = result.exchanges.map((exchange, index) => {
      const file = `response-${index + 1}.html`
      writeFileSync(join(dir, file), exchange.response.data)
      // 原生/网络凭据不写入场景；匹配摘要已覆盖实际请求头。
      const headers = responseHeadersForStorage(exchange.response.headers)
      return {
        ...exchange,
        response: {
          ...exchange.response,
          data: undefined,
          headers,
          file,
          fileEncoding: 'utf-8',
        },
      }
    })
    writeFileSync(join(dir, 'scenario.json'), JSON.stringify({
      version: 1,
      sourceId: result.sourceId,
      operation: result.operation,
      args,
      initialCache: options.scenario?.initialCache,
      provenance,
      status: result.status,
      diagnostic: result.diagnostic,
      budget: result.budget,
      exchanges,
    }, null, 2))
  })
}

export type ScenarioFile = Omit<Scenario, 'exchanges'> & {
  exchanges: (Omit<Exchange, 'response'> & { response: Omit<Exchange['response'], 'data'> & { data?: string, file?: string, fileEncoding?: string } })[]
}

export function scenarioFiles(id: string) {
  const directory = join(FIXTURES_DIR, id)
  if (!existsSync(directory))
    return []
  return readdirSync(directory)
    .filter(file => file.endsWith('.scenario.json'))
    .sort()
    .map(file => join(directory, file))
}

/** 输出路径可以从本次命令的工作目录直接回放。 */
export function scenarioPath(file: string) {
  return relative(process.cwd(), file)
}

/** 读取元信息时不要求响应已取得；路径和格式错误仍直接拒绝。 */
export function readScenario(file: string): ScenarioFile {
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file)))
  if (data?.version !== 1 || typeof data.sourceId !== 'string' || !/^[a-z0-9]+$/i.test(data.sourceId) || typeof data.operation !== 'string' || !isReadOperation(data.operation) || !Array.isArray(data.args) || !['historical', 'synthetic', 'recorded'].includes(data.provenance) || !Array.isArray(data.exchanges))
    throw new Error('无效或不完整的回放场景')
  scenarioInputs(data.operation, data.args)
  const cache = data.initialCache
  if (cache !== undefined && (!cache || typeof cache !== 'object' || Array.isArray(cache) || Object.values(cache).some(value => typeof value !== 'string')))
    throw new Error('无效的场景初始缓存')
  for (const exchange of data.exchanges) {
    if (!exchange?.request || !['get', 'head', 'post', 'webview'].includes(exchange.request.method) || !/^[a-f0-9]{64}$/.test(exchange.request.fingerprint) || !Number.isInteger(exchange.response?.statusCode))
      throw new Error('无效请求或响应元数据')
    if (exchange.request.dynamicBody !== undefined && (exchange.request.method !== 'post' || typeof exchange.request.dynamicBody !== 'boolean'))
      throw new Error('无效动态请求体标记')
    if (exchange.response.file !== undefined) {
      if (!/^[\w-]+\.(?:html|json)$/i.test(exchange.response.file))
        throw new Error('响应路径越界')
    }
    if (exchange.response.fileEncoding !== undefined) {
      if (typeof exchange.response.fileEncoding !== 'string' || !exchange.response.fileEncoding)
        throw new Error('无效响应文件编码')
      new TextDecoder(exchange.response.fileEncoding, { fatal: true }).decode()
    }
    if ((exchange.response.file === undefined && typeof exchange.response.data !== 'string') || !exchange.response.headers || typeof exchange.response.headers !== 'object')
      throw new Error('缺少响应内容')
    exchange.charset ??= null
    exchange.capturedAt ??= null
  }
  return data as ScenarioFile
}

export function inspectScenarios(id: string) {
  return scenarioFiles(id).map((file) => {
    const path = scenarioPath(file)
    try {
      const { sourceId, operation, provenance } = readScenario(file)
      if (sourceId === id)
        return { file: path, operation: APP_OPERATIONS[operation].operation, provenance }
    }
    catch {
      // 损坏的清单仍可定位，其他场景继续列出。
    }
    return {
      file: path,
      diagnostic: { code: 'operation', field: 'scenario.file' },
    }
  })
}

/** 严格回放才读取全部响应；旧快照默认 UTF-8，原始文件须显式声明编码。 */
export function loadScenario(file: string): Scenario {
  const data = readScenario(file)
  const root = realpathSync(dirname(resolve(file)))
  for (const exchange of data.exchanges) {
    if (exchange.response.file !== undefined) {
      const path = realpathSync(join(root, exchange.response.file))
      const inside = relative(root, path)
      if (inside === '..' || inside.startsWith(`..${sep}`))
        throw new Error('响应路径越界')
      exchange.response.data = new TextDecoder(exchange.response.fileEncoding ?? 'utf-8', { fatal: true }).decode(readFileSync(path))
    }
    if (typeof exchange.response.data !== 'string' || !exchange.response.headers || typeof exchange.response.headers !== 'object')
      throw new Error('缺少响应内容')
  }
  return data as Scenario
}

export async function recordOperation(source: SourceDefinition, operation: Operation, args: unknown[], outputDir: string, options: RunOptions = {}) {
  const result = await runOperation(source, operation, args, options)
  // 取消后不提交成功记录；迟到回调也没有文件写入入口。
  let path: string | undefined
  try {
    path = options.signal?.aborted
      ? undefined
      : saveRun(result, args, outputDir, options)
  }
  catch {
    result.status = 'failed'
    delete result.data
    result.diagnostic = new SourceError('io', { sourceId: source.id, operation, field: 'sample.write' }).diagnostic()
  }
  return { result, path }
}
