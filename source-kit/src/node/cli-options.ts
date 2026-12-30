import { parseArgs } from 'node:util'
import { commandOperations } from './operation-input.ts'

const flag = { type: 'boolean' } as const
const value = { type: 'string' } as const
const numeric = { type: 'string', numeric: true } as const
const flags = {
  'help': flag,
  'json': flag,
  'scenario': { type: 'string', multiple: true },
  'outdir': value,
  'record': flag,
  'network': flag,
  'offline': flag,
  'book-url': value,
  'chapter': value,
  'details': flag,
  'profile': flag,
  'scenarios': flag,
  'within': value,
  'limit': numeric,
  'selector': value,
  'attr': value,
  'exclude': value,
  'explain': flag,
  'sanitize': flag,
  'no-classes': flag,
  'keep-indent': flag,
  'no-images': flag,
  'request-ms': numeric,
  'operation-ms': numeric,
  'max-pages': numeric,
  'name': value,
  'url': value,
  'method': value,
  'find': flag,
  'no-find': flag,
  'login': flag,
  'no-login': flag,
  'preview': flag,
  'source-id': value,
  'status': numeric,
  'charset': value,
  'captured-at': value,
  'format': value,
  'require-evidence': flag,
} as const

type Option = keyof typeof flags
const budgetFlags = ['request-ms', 'operation-ms', 'max-pages'] as const
const executionFlags = [
  'scenario',
  'network',
  'details',
  ...budgetFlags,
] as const

const metadataFlags = [
  'source-id',
  'url',
  'status',
  'charset',
  'captured-at',
] as const

interface Command {
  usage: string
  options: readonly Option[]
  required?: Option[]
  note?: string
}

function command({ usage, options, required = [], note }: Command) {
  const names: Option[] = [
    ...required,
    ...options,
    'json',
  ]
  return {
    usage,
    required,
    options: Object.fromEntries(names.map(key => [
      key,
      'numeric' in flags[key]
        ? 'number'
        : flags[key].type,
    ])),
    note,
  }
}

const sourceCommands = {
  inspect: command({
    usage: 'source inspect <id>',
    options: ['scenarios'],
  }),
  new: command({
    usage: 'source new <id>',
    required: ['name', 'url'],
    options: [
      'method',
      'find',
      'no-find',
      'login',
      'no-login',
      'preview',
      'outdir',
    ],
    note: '--method 支持 GET 或 POST。--find 与 --no-find 互斥，--login 与 --no-login 互斥。',
  }),
  import: command({
    usage: 'source import <文件>',
    options: ['format', 'outdir', ...metadataFlags],
    note: `--format 支持 html 或 evidence。evidence 从清单读取元数据，禁止同时传入 ${metadataFlags.map(key => `--${key}`).join('、')}。`,
  }),
  fixture: command({
    usage: 'source fixture <候选sample.json>',
    required: ['name'],
    options: ['preview', 'outdir'],
  }),
  run: command({
    usage: 'source run <id> <作者操作> [JSON对象]',
    options: [
      ...executionFlags,
      'record',
      'outdir',
      'profile',
    ],
    note: '--scenario 与 --network 互斥。--record 与 --outdir 必须一起使用。',
  }),
  replay: command({
    usage: 'source replay <场景文件>',
    options: ['details', 'profile', ...budgetFlags],
  }),
  record: command({
    usage: 'source record <id> <作者操作> [JSON对象]',
    required: ['outdir'],
    options: executionFlags,
    note: '--scenario 与 --network 互斥。',
  }),
  check: command({
    usage: 'source check <id>',
    options: [
      ...executionFlags,
      'offline',
      'book-url',
      'chapter',
      'profile',
    ],
    note: '默认离线，--scenario 可重复。--network 使用搜索或发现种子。--book-url 指定列表中的书，--chapter 取 first、middle、last 或从 0 起的目录索引。',
  }),
  verify: command({
    usage: 'source verify <id>',
    options: [
      'scenario',
      'details',
      'require-evidence',
      'profile',
      ...budgetFlags,
    ],
    note: '--scenario 可重复。',
  }),
}

const commands = {
  ...sourceCommands,
  htmlQuery: command({
    usage: 'html query <HTML文件>',
    required: ['selector'],
    options: ['within', 'attr', 'details', 'limit'],
    note: '--limit 需要 --details。',
  }),
  htmlContent: command({
    usage: 'html content <HTML文件>',
    required: ['selector'],
    options: [
      'exclude',
      'sanitize',
      'no-classes',
      'keep-indent',
      'no-images',
      'url',
      'explain',
      'details',
    ],
  }),
  batchRecord: command({
    usage: 'record [id]',
    options: ['outdir', ...budgetFlags],
    note: '按 tests/seeds/<id>.ts 中的种子联网批量录制。',
  }),
}

const help = {
  version: 1,
  status: 'help',
  commands,
  operations: commandOperations,
  budget: {
    requestMs: 10000,
    operationMs: 30000,
    maxPages: 100,
    flags: budgetFlags.map(name => `--${name}`),
  },
  exits: { success: 0, failedOrIncomplete: 1, cancelled: 130 },
  notes: [
    'html 在本地 UTF-8 样本上查询或提取正文。--details 输出匹配值或正文，--explain 输出过滤计数。',
    '--profile 为每次 Node 执行收集请求、DOM、提取和状态统计。',
    'run 和单次 record 使用作者操作名。无业务输入的操作可省略 JSON 对象。',
    'replay 从场景读取源、操作和参数。场景与执行报告保留版本 1 的操作名。',
    '默认离线。check、run 和单次 record 需显式传 --network 才会访问网络。qysg record <id> 按 tests/seeds/<id>.ts 的默认导出联网批量录制。',
    'verify 检查类型、源测试、场景及隔离构建的 App 出口。跳过必要检查时非零退出。',
    'stdout 返回版本化 JSON。预览输出代码，--details 可查看解析结果和 verify 失败的位置。',
  ],
}

export class CliError extends Error {
  constructor(readonly field: string, readonly reason: string, readonly option?: string) {
    super(field)
  }
}

function parseCommand(argv: string[]) {
  try {
    return parseArgs({ args: argv, allowPositionals: true, options: flags })
  }
  catch (error) {
    // 原生错误信息可能带有完整实参。
    if (error instanceof Error && 'code' in error && error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION')
      throw new CliError('cli.option', 'unknown-option')
    // parseArgs 仅在消息里提供出错的选项名，输出限定为声明过的键。
    const key = error instanceof Error && /^Option '--([a-z-]+)(?: <value>)?'/.exec(error.message)?.[1]
    if (key && Object.hasOwn(flags, key)) {
      throw new CliError('cli.option', argv.at(-1) === `--${key}`
        ? 'missing-value'
        : 'invalid-value', key)
    }
    throw new CliError('cli.option', 'invalid-value')
  }
}

function commandKey(command: string, id: string, recording: boolean): keyof typeof commands {
  if (recording)
    return 'batchRecord'
  if (command === 'html' && id === 'query')
    return 'htmlQuery'
  if (command === 'html' && id === 'content')
    return 'htmlContent'
  if (Object.hasOwn(sourceCommands, command))
    return command as keyof typeof commands
  throw new CliError('cli.command', 'unknown-command')
}

export function parseCli(argv: string[], recording: boolean) {
  const { values, positionals } = parseCommand(argv)
  const [command, id] = positionals
  if (!recording && (!command || command === 'help' || (command === 'html' && !id && values.help))) {
    return { help }
  }
  const key = commandKey(command, id, recording)
  const definition = commands[key]
  if (values.help) {
    const report = {
      version: 1,
      status: 'help',
      command: key,
      ...definition,
      operations: key === 'run' || key === 'record'
        ? commandOperations
        : undefined,
    }
    return { help: report }
  }
  for (const option of Object.keys(values)) {
    if (!Object.hasOwn(definition.options, option))
      throw new CliError('cli.option', 'unsupported-option', option)
  }
  for (const option of definition.required) {
    if (!values[option]) {
      throw new CliError(option === 'selector'
        ? 'html.selector'
        : 'cli.option', 'missing-option', option)
    }
  }
  if (!recording && !id && command !== 'html')
    throw new CliError('cli.input', 'missing-argument')
  for (const option of budgetFlags) {
    if (values[option] === undefined)
      continue
    const amount = Number(values[option])
    if (!Number.isInteger(amount) || amount < 1 || amount > 2147483647)
      throw new CliError('cli.option', 'invalid-value', option)
  }
  if (values.network && values.offline)
    throw new CliError('cli.option', 'conflicting-options', 'offline')
  const chapter = values.chapter
  if (chapter !== undefined && !['first', 'middle', 'last'].includes(chapter)) {
    if (!/^(?:0|[1-9]\d*)$/.test(chapter) || !Number.isSafeInteger(Number(chapter)))
      throw new CliError('cli.option', 'invalid-value', 'chapter')
  }
  if (values['book-url'] !== undefined && !values['book-url'].trim())
    throw new CliError('cli.option', 'invalid-value', 'book-url')
  if ((key !== 'verify' && key !== 'check' && (values.scenario?.length ?? 0) > 1) || (values.network && values.scenario))
    throw new CliError('cli.option', 'conflicting-options', 'scenario')
  if (key === 'run') {
    if (values.record && !values.outdir)
      throw new CliError('cli.option', 'missing-option', 'outdir')
    if (values.outdir !== undefined && !values.record)
      throw new CliError('cli.option', 'missing-option', 'record')
  }
  if (values.find && values['no-find'])
    throw new CliError('cli.option', 'conflicting-options', 'find')
  if (values.login && values['no-login'])
    throw new CliError('cli.option', 'conflicting-options', 'login')
  if (values.format === 'evidence') {
    const conflict = metadataFlags.find(option => values[option] !== undefined)
    if (conflict)
      throw new CliError('cli.option', 'conflicting-options', conflict)
  }
  if (values.limit !== undefined && !values.details)
    throw new CliError('html.limit', 'requires-details', 'limit')
  return { values, positionals }
}
