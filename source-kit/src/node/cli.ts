import type { Operation } from './run.ts'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { parseArgs } from 'node:util'
import { SourceDefinitionError } from '../core/source-definition.ts'
import { loadDefaultUserAgent, ProjectConfigError } from './config.ts'
import { EvidenceError, freezeFixture, importEvidence } from './evidence.ts'
import { inspectHtml } from './html.ts'
import { generateTemplate, GenerationError, writeSource } from './new.ts'
import { commandArgs, commandOperation, commandOperations, OperationInputError } from './operation-input.ts'
import { SOURCES_DIR } from './paths.ts'
import { loadSource, recordSources } from './record.ts'
import { runSource, summarizeRun } from './run.ts'
import { importSample, loadScenario, recordOperation } from './samples.ts'
import { sourceEntries } from './source-entries.ts'
import { verifySource } from './verify.ts'

const help = {
  version: 1,
  status: 'help',
  commands: {
    htmlQuery: 'html query <HTML文件> --selector CSS [--attr 属性] [--details] [--json]',
    htmlContent: 'html content <HTML文件> --selector CSS [--exclude CSS] [--sanitize] [--no-classes] [--keep-indent] [--no-images] [--url 基准地址] [--explain] [--details] [--json]',
    inspect: 'source inspect <id> [--json]',
    new: 'source new <id> --name <名称> --url <站点URL> [--method GET|POST] [--find|--no-find] [--login|--no-login] [--preview] [--outdir 目录]',
    import: 'source import <文件> [--format html|evidence] [--outdir 目录] [--source-id id] [--url 已知来源] [--status HTTP状态] [--charset 编码] [--captured-at 时间]',
    fixture: 'source fixture <候选sample.json> --name <场景名> [--preview] [--outdir 目录]',
    run: 'source run <id> <作者操作> [JSON对象] [--scenario 文件 | --network] [--record --outdir 目录] [--details] [--profile]',
    replay: 'source replay <场景文件> [--details] [--profile]',
    record: 'source record <id> <作者操作> [JSON对象] --outdir 目录 [--network | --scenario 文件]',
    verify: 'source verify <id> [--scenario 文件（可重复）] [--require-evidence] [--details] [--profile]',
  },
  operations: commandOperations,
  budget: {
    requestMs: 10000,
    operationMs: 30000,
    maxPages: 100,
    flags: ['--request-ms', '--operation-ms', '--max-pages'],
  },
  exits: { success: 0, failedOrIncomplete: 1, cancelled: 130 },
  notes: [
    'html 在本地 UTF-8 样本上查询或提取正文。--details 输出匹配值或正文，--explain 输出过滤计数。',
    '--profile 为每次 Node 执行收集请求、DOM、提取和状态统计。',
    'run 和单次 record 使用作者操作名。无业务输入的操作可省略 JSON 对象。',
    'replay 从场景读取源、操作和参数。场景与执行报告保留版本 1 的操作名。',
    '默认离线。run 和单次 record 需显式传 --network 才会访问网络。qysg record <id> 按 tests/seeds/<id>.ts 的默认导出联网批量录制。',
    'verify 检查类型、源测试、场景及隔离构建的 App 出口。跳过必要检查时非零退出。',
    'stdout 返回版本化 JSON。预览输出代码，--details 可查看解析结果和 verify 失败的位置。',
  ],
}

/** 参数、JSON 与退出码属于入口；业务调用既有服务。 */
export async function operationMain(argv: string[], recording = false) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  process.once('SIGINT', cancel)
  let field = 'cli.input'
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        'scenario': { type: 'string', multiple: true },
        'outdir': { type: 'string' },
        'record': { type: 'boolean' },
        'network': { type: 'boolean' },
        'details': { type: 'boolean' },
        'profile': { type: 'boolean' },
        'selector': { type: 'string' },
        'attr': { type: 'string' },
        'exclude': { type: 'string' },
        'explain': { type: 'boolean' },
        'sanitize': { type: 'boolean' },
        'no-classes': { type: 'boolean' },
        'keep-indent': { type: 'boolean' },
        'no-images': { type: 'boolean' },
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
      },
    })
    const [command, id, name, encoded] = positionals
    if (values.help || command === 'help' || (!command && !recording)) {
      process.stdout.write(`${JSON.stringify(help)}\n`)
      return
    }
    const budgetFlags = ['request-ms', 'operation-ms', 'max-pages'] as const
    const executionFlags = [
      'scenario',
      'network',
      'record',
      'outdir',
      'details',
      ...budgetFlags,
    ]
    const allowed = recording
      ? ['outdir', ...budgetFlags]
      : {
          new: [
            'name',
            'url',
            'method',
            'find',
            'no-find',
            'login',
            'no-login',
            'preview',
            'outdir',
          ],
          import: [
            'format',
            'outdir',
            'source-id',
            'url',
            'status',
            'charset',
            'captured-at',
          ],
          fixture: ['name', 'preview', 'outdir'],
          inspect: [],
          html: id === 'query'
            ? ['selector', 'attr', 'details']
            : [
                'selector',
                'exclude',
                'sanitize',
                'no-classes',
                'keep-indent',
                'no-images',
                'url',
                'explain',
                'details',
              ],
          run: [...executionFlags, 'profile'],
          replay: ['details', 'profile', ...budgetFlags],
          record: executionFlags,
          verify: [
            'scenario',
            'details',
            'require-evidence',
            'profile',
            ...budgetFlags,
          ],
        }[command]
    if (!allowed || Object.keys(values).some(key => !['json', ...allowed].includes(key)))
      throw new Error('该命令不支持此选项')
    if (command === 'html' && !recording) {
      if ((id !== 'query' && id !== 'content') || positionals.length !== 3)
        throw new Error('请指定 html query 或 html content 和样本文件')
      field = 'html.file'
      const input = readFileSync(name, 'utf8')
      field = 'html.selector'
      if (!values.selector?.trim())
        throw new Error('缺少选择器')
      const result = await inspectHtml(id, input, {
        selector: values.selector,
        attr: values.attr,
        details: values.details,
        explain: values.explain,
        content: {
          exclude: values.exclude,
          sanitize: values.sanitize,
          filter: { classes: !values['no-classes'] },
          image: values['no-images'] ? false : undefined,
          indent: values['keep-indent'] ? 'preserve' : 'trim',
          baseUrl: values.url,
        },
      })
      process.stdout.write(`${JSON.stringify(result)}\n`)
      if (result.status === 'failed')
        process.exitCode = 1
      return
    }
    if (positionals.length > (recording
      ? 1
      : ['run', 'record'].includes(command)
          ? 4
          : 2)) {
      throw new Error('多余参数')
    }
    for (const flag of budgetFlags) {
      if (values[flag] !== undefined && (!Number.isInteger(Number(values[flag])) || Number(values[flag]) <= 0 || Number(values[flag]) > 2147483647))
        throw new Error('预算必须为可用的正整数')
    }
    const usesTransport = recording || ['verify', 'run', 'record', 'replay'].includes(command)
    const defaultUA = usesTransport
      ? await loadDefaultUserAgent()
      : undefined
    const options = {
      defaultUA,
      signal: controller.signal,
      details: values.details,
      profile: values.profile,
      network: recording || values.network === true,
      requestMs: values['request-ms'] === undefined
        ? undefined
        : Number(values['request-ms']),
      operationMs: values['operation-ms'] === undefined
        ? undefined
        : Number(values['operation-ms']),
      maxPages: values['max-pages'] === undefined
        ? undefined
        : Number(values['max-pages']),
    }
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
      const input = {
        id: id ?? '',
        name: values.name ?? '',
        baseUrl: (values.url ?? '').replace(/\/+$/, ''),
        searchMethod: (values.method ?? 'GET').toUpperCase() as 'GET' | 'POST',
        hasFind: !values['no-find'],
        hasLogin: values.login === true,
      }
      const content = generateTemplate(input)
      const path = values.preview
        ? resolve(values.outdir ?? SOURCES_DIR, `${input.id}.ts`)
        : writeSource(input, values.outdir)
      process.stdout.write(`${JSON.stringify({
        version: 1,
        sourceId: input.id,
        status: values.preview ? 'preview' : 'created',
        path,
        ...(values.preview
          ? { content }
          : {}),
      })}\n`)
      return
    }
    if (command === 'import') {
      if (!id)
        throw new Error('缺少待导入文件')
      if (values.format === 'evidence') {
        if ([
          'source-id',
          'url',
          'status',
          'charset',
          'captured-at',
        ].some(key => Object.hasOwn(values, key))) {
          throw new Error('证据元数据以清单为准')
        }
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
      const path = importSample(id, values.outdir, {
        sourceId: values['source-id'],
        url: values.url,
        statusCode: values.status === undefined
          ? undefined
          : Number(values.status),
        charset: values.charset,
        capturedAt: values['captured-at'],
      })
      process.stdout.write(`${JSON.stringify({ version: 1, status: 'candidate', path })}\n`)
      return
    }
    if (command === 'fixture') {
      field = 'evidence.fixture'
      const result = freezeFixture(id, values.name ?? '', { preview: values.preview, outdir: values.outdir })
      process.stdout.write(`${JSON.stringify(result)}\n`)
      if (result.status === 'incomplete')
        process.exitCode = 1
      return
    }
    if (command === 'inspect') {
      field = 'source'
      if (!id)
        throw new Error('缺少源 ID')
      const source = await loadSource(id)
      const [entry] = sourceEntries(SOURCES_DIR, id)
      process.stdout.write(`${JSON.stringify({
        version: 1,
        status: 'passed',
        id,
        entry: `src/${entry.file}`,
        pages: source.pages ?? {},
        actions: Object.keys(source.actions ?? {}),
        operations: Object.keys(source.operations),
      })}\n`)
      return
    }
    if (command === 'verify') {
      if (!id)
        throw new Error('缺少源 ID')
      field = 'verify'
      const result = await verifySource(id, {
        ...options,
        scenarioFiles: values.scenario,
        details: values.details,
        requireEvidence: values['require-evidence'],
      })
      process.stdout.write(`${JSON.stringify(result)}\n`)
      if (result.status !== 'passed')
        process.exitCode = controller.signal.aborted ? 130 : 1
      return
    }
    if ((values.scenario?.length ?? 0) > 1 || (values.network && values.scenario))
      throw new Error('执行模式冲突或缺少场景')
    let sourceId: string
    let operation: Operation
    let args: unknown[]
    let scenario: ReturnType<typeof loadScenario> | undefined
    if (command === 'replay') {
      field = 'scenario.file'
      if (!id)
        throw new Error('缺少场景文件')
      scenario = loadScenario(id)
      sourceId = scenario.sourceId
      operation = scenario.operation
      args = scenario.args
    }
    else {
      field = 'cli.operation'
      const selected = commandOperation(name ?? '')
      if (!selected)
        throw new Error('未知作者操作')
      operation = selected
      field = 'operation.input'
      args = commandArgs(selected, JSON.parse(encoded ?? '{}'))
      sourceId = id ?? ''
      field = 'scenario.file'
      if (values.scenario)
        scenario = loadScenario(values.scenario[0])
    }
    field = 'source.id'
    const source = await loadSource(sourceId)
    let path: string | undefined
    let result
    if (values.record || command === 'record') {
      if (!values.outdir)
        throw new Error('--record 需要 --outdir')
      const saved = await recordOperation(source, operation, args, values.outdir, { ...options, scenario })
      result = saved.result
      path = saved.path
    }
    else {
      result = await runSource(source, operation, args, { ...options, scenario })
    }
    process.stdout.write(`${JSON.stringify({
      ...summarizeRun(result),
      ...(values.details
        ? { data: result.data }
        : {}),
      path,
    })}\n`)
    if (result.status === 'failed')
      process.exitCode = controller.signal.aborted ? 130 : 1
  }
  catch (error) {
    const code = controller.signal.aborted
      ? 'cancelled'
      : error instanceof Error && 'code' in error && typeof error.code === 'string' && [
        'EACCES',
        'EPERM',
        'ENOENT',
        'EEXIST',
        'ENOTDIR',
      ].includes(error.code)
        ? 'io'
        : 'operation'
    const invalidDefinition = error instanceof SourceDefinitionError
    process.stdout.write(`${JSON.stringify({
      version: 1,
      status: 'failed',
      diagnostic: {
        code,
        field: invalidDefinition || error instanceof GenerationError || error instanceof EvidenceError || error instanceof ProjectConfigError || error instanceof OperationInputError
          ? error.field
          : field,
        ...(invalidDefinition
          ? { sourceId: error.sourceId, replacement: error.replacement }
          : {}),
      },
    })}\n`)
    process.stderr.write('操作失败。请查看 diagnostic.field，或运行 qysg source help 查看命令和输入。\n')
    process.exitCode = controller.signal.aborted ? 130 : 1
  }
  finally {
    process.removeListener('SIGINT', cancel)
  }
}
