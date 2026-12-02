import type { Operation } from './run.ts'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { tsImport } from 'tsx/esm/api'
import { EvidenceError, freezeFixture, importEvidence } from './evidence.ts'
import { generateTemplate, GenerationError, writeSource } from './new.ts'
import { ROOT, SOURCES_DIR } from './paths.ts'
import { loadSource, recordSources } from './record.ts'
import { runSource, summarizeRun } from './run.ts'
import { importSample, loadScenario, recordOperation } from './samples.ts'
import { verifySource } from './verify.ts'

const help = {
  version: 1,
  status: 'help',
  commands: {
    new: 'source new <id> --name <名称> --url <站点URL> [--method GET|POST] [--find|--no-find] [--login|--no-login] [--preview] [--outdir 目录]',
    import: 'source import <文件> [--format html|evidence] [--outdir 目录] [--source-id id] [--url 已知来源] [--status HTTP状态] [--charset 编码] [--captured-at 时间]',
    fixture: 'source fixture <候选sample.json> --name <场景名> [--preview] [--outdir 目录]',
    run: 'source run <id> <operation> <JSON数组> [--scenario 文件 | --network] [--record --outdir 目录] [--details]',
    replay: 'source replay <id> <operation> <JSON数组> --scenario 文件',
    record: 'source record <id> <operation> <JSON数组> --outdir 目录 [--network | --scenario 文件]',
    verify: 'source verify <id> [--scenario 文件（可重复）] [--require-evidence] [--details]',
  },
  budget: { requestMs: 10000, operationMs: 30000, maxPages: 100, flags: ['--request-ms', '--operation-ms', '--max-pages'] },
  exits: { success: 0, failedOrIncomplete: 1, cancelled: 130 },
  notes: ['默认离线；网络须显式授权。pnpm record 为原有联网批量入口。', 'verify 使用已有类型检查、源测试、指定或默认场景及隔离构建/App 契约检查；跳过必要检查时非零退出。', 'stdout 始终为版本化 JSON；预览显式输出代码，details 才包含解析结果。'],
}

/** 参数、JSON 与退出码属于入口；业务调用既有服务。 */
export async function operationMain(argv: string[], recording = false) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  process.once('SIGINT', cancel)
  let field = 'cli.input'
  try {
    const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
      'scenario': { type: 'string', multiple: true },
      'outdir': { type: 'string' },
      'record': { type: 'boolean' },
      'network': { type: 'boolean' },
      'details': { type: 'boolean' },
      'request-ms': { type: 'string' },
      'operation-ms': { type: 'string' },
      'max-pages': { type: 'string' },
      'help': { type: 'boolean' },
      'json': { type: 'boolean' },
      'name': { type: 'string' },
      'url': { type: 'string' },
      'method': { type: 'string' },
      'find': { type: 'boolean' },
      'no-find': { type: 'boolean' },
      'login': { type: 'boolean' },
      'no-login': { type: 'boolean' },
      'preview': { type: 'boolean' },
      'source-id': { type: 'string' },
      'status': { type: 'string' },
      'charset': { type: 'string' },
      'captured-at': { type: 'string' },
      'format': { type: 'string' },
      'require-evidence': { type: 'boolean' },
    } })
    const [command, id, operation, encoded = '[]'] = positionals
    if (values.help || command === 'help' || (!command && !recording)) {
      process.stdout.write(`${JSON.stringify(help)}\n`)
      return
    }
    const budgetFlags = ['request-ms', 'operation-ms', 'max-pages']
    const executionFlags = ['scenario', 'network', 'record', 'outdir', 'details', ...budgetFlags]
    const allowed = recording
      ? ['outdir', ...budgetFlags]
      : {
          new: ['name', 'url', 'method', 'find', 'no-find', 'login', 'no-login', 'preview', 'outdir'],
          import: ['format', 'outdir', 'source-id', 'url', 'status', 'charset', 'captured-at'],
          fixture: ['name', 'preview', 'outdir'],
          run: executionFlags,
          replay: executionFlags,
          record: executionFlags,
          verify: ['scenario', 'details', 'require-evidence', ...budgetFlags],
        }[command]
    if (!allowed || Object.keys(values).some(key => !['json', ...allowed].includes(key)))
      throw new Error('该命令不支持此选项')
    if (positionals.length > (recording ? 1 : ['run', 'replay', 'record'].includes(command) ? 4 : 2))
      throw new Error('多余参数')
    for (const flag of budgetFlags) {
      if (values[flag] !== undefined && (!Number.isInteger(Number(values[flag])) || Number(values[flag]) <= 0 || Number(values[flag]) > 2147483647))
        throw new Error('预算必须为可用的正整数')
    }
    const configPath = resolve(ROOT, 'qysg.config.ts')
    const usesTransport = recording || ['verify', 'run', 'record', 'replay'].includes(command)
    const defaultUA = usesTransport && existsSync(configPath) ? (await tsImport(pathToFileURL(configPath).href, import.meta.url)).DEFAULT_UA : undefined
    const options = { defaultUA, signal: controller.signal, details: values.details, network: recording || values.network === true, requestMs: values['request-ms'] === undefined ? undefined : Number(values['request-ms']), operationMs: values['operation-ms'] === undefined ? undefined : Number(values['operation-ms']), maxPages: values['max-pages'] === undefined ? undefined : Number(values['max-pages']) }
    if (recording) {
      const records = await recordSources(positionals[0], { ...options, outputDir: values.outdir })
      process.stdout.write(`${JSON.stringify({ version: 1, records })}\n`)
      if (controller.signal.aborted || !records.length || records.some(record => record.status === 'failed'))
        process.exitCode = controller.signal.aborted ? 130 : 1
      return
    }
    if (command === 'new') {
      if ((values.find && values['no-find']) || (values.login && values['no-login']))
        throw new Error('能力选项冲突')
      const input = { id: id ?? '', name: values.name ?? '', baseUrl: (values.url ?? '').replace(/\/+$/, ''), searchMethod: (values.method ?? 'GET').toUpperCase() as 'GET' | 'POST', hasFind: !values['no-find'], hasLogin: values.login === true }
      const content = generateTemplate(input)
      const path = values.preview ? resolve(values.outdir ?? SOURCES_DIR, `${input.id}.ts`) : writeSource(input, values.outdir)
      process.stdout.write(`${JSON.stringify({ version: 1, sourceId: input.id, status: values.preview ? 'preview' : 'created', path, ...(values.preview ? { content } : {}) })}\n`)
      return
    }
    if (command === 'import') {
      if (!id)
        throw new Error('缺少待导入文件')
      if (values.format === 'evidence') {
        if (['source-id', 'url', 'status', 'charset', 'captured-at'].some(key => values[key] !== undefined))
          throw new Error('证据元数据以清单为准')
        field = 'evidence.import'
        process.stdout.write(`${JSON.stringify(importEvidence(id, values.outdir))}\n`)
        return
      }
      if (values.format !== undefined && values.format !== 'html')
        throw new Error('未知导入格式')
      field = 'sample.metadata'
      if (values.status !== undefined && (!Number.isInteger(Number(values.status)) || Number(values.status) < 100 || Number(values.status) > 599))
        throw new Error('无效状态')
      if (values['captured-at'] !== undefined && !Number.isFinite(Date.parse(values['captured-at'])))
        throw new Error('无效采集时间')
      field = 'sample.import'
      const path = importSample(id, values.outdir, { sourceId: values['source-id'], url: values.url, statusCode: values.status === undefined ? undefined : Number(values.status), charset: values.charset, capturedAt: values['captured-at'] })
      process.stdout.write(`${JSON.stringify({ version: 1, status: 'candidate', path })}\n`)
      return
    }
    if (command === 'fixture') {
      field = 'evidence.fixture'
      const result = freezeFixture(id, values.name, { preview: values.preview, outdir: values.outdir })
      process.stdout.write(`${JSON.stringify(result)}\n`)
      if (result.status === 'incomplete')
        process.exitCode = 1
      return
    }
    if (command === 'verify') {
      if (!id)
        throw new Error('缺少源 ID')
      field = 'verify'
      const result = await verifySource(id, { ...options, scenarioFiles: values.scenario, details: values.details, requireEvidence: values['require-evidence'] })
      process.stdout.write(`${JSON.stringify(result)}\n`)
      if (result.status !== 'passed')
        process.exitCode = controller.signal.aborted ? 130 : 1
      return
    }
    if (!['run', 'replay', 'record'].includes(command) || !id || !operation)
      throw new Error('用法: pnpm source run <id> <operation> <JSON数组> [--scenario 文件]；pnpm source import <HTML文件> [--outdir 目录]')
    const args: unknown = JSON.parse(encoded)
    if (!Array.isArray(args))
      throw new Error('操作参数必须为 JSON 数组')
    if ((values.scenario?.length ?? 0) > 1 || (command === 'replay' && !values.scenario?.length) || (values.network && values.scenario))
      throw new Error('执行模式冲突或缺少场景')
    field = 'source.id'
    const source = await loadSource(id)
    field = 'scenario.file'
    const scenario = values.scenario ? loadScenario(values.scenario[0]) : undefined
    let path: string | undefined
    let result
    if (values.record || command === 'record') {
      if (!values.outdir)
        throw new Error('--record 需要 --outdir')
      const saved = await recordOperation(source, operation as Operation, args, values.outdir, { ...options, scenario })
      result = saved.result
      path = saved.path
    }
    else {
      result = await runSource(source, operation as Operation, args, { ...options, scenario })
    }
    process.stdout.write(`${JSON.stringify({ ...summarizeRun(result), ...(values.details ? { data: result.data } : {}), path })}\n`)
    if (result.status === 'failed')
      process.exitCode = controller.signal.aborted ? 130 : 1
  }
  catch (error) {
    const code = controller.signal.aborted ? 'cancelled' : typeof error?.code === 'string' && ['EACCES', 'EPERM', 'ENOENT', 'EEXIST', 'ENOTDIR'].includes(error.code) ? 'io' : 'operation'
    process.stdout.write(`${JSON.stringify({ version: 1, status: 'failed', diagnostic: { code, field: error instanceof GenerationError || error instanceof EvidenceError ? error.field : field } })}\n`)
    process.stderr.write('操作失败：检查命令参数、源、场景及文件权限。\n')
    process.exitCode = controller.signal.aborted ? 130 : 1
  }
  finally {
    process.removeListener('SIGINT', cancel)
  }
}
