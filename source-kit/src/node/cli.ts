import type { Operation, RunOptions } from './run.ts'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { pageRenderer } from '../app/document.ts'
import { SourceDefinitionError } from '../core/source-definition.ts'
import { compilePages } from '../vite/compile.ts'
import { checkSource } from './check.ts'
import { CliError, parseCli } from './cli-options.ts'
import { loadDefaultUserAgent, ProjectConfigError } from './config.ts'
import { EvidenceError, freezeFixture, importEvidence } from './evidence.ts'
import { inspectHtml } from './html.ts'
import { checkSeeds, resolvePhysical } from './inputs.ts'
import { generateTemplate, GenerationError, writeSource } from './new.ts'
import { commandArgs, commandOperation, OperationInputError } from './operation-input.ts'
import { ROOT, SEEDS_DIR, SOURCES_DIR } from './paths.ts'
import { loadSource, recordSources } from './record.ts'
import { runOperation, summarizeRun } from './run.ts'
import { importSample, inspectScenarios, loadScenario, recordOperation } from './samples.ts'
import { sourceEntries } from './source-entries.ts'
import { verifySource } from './verify.ts'

function errorDetails(error: unknown, field: string) {
  if (error instanceof CliError)
    return { field: error.field, reason: error.reason, option: error.option }
  if (error instanceof OperationInputError)
    return { field: error.field, reason: error.reason }
  if (error instanceof SourceDefinitionError)
    return { field: error.field, sourceId: error.sourceId, replacement: error.replacement }
  if (error instanceof GenerationError) {
    return {
      field: error.field,
      reason: error.field === 'source.exists'
        ? 'already-exists'
        : 'invalid-value',
    }
  }
  if (error instanceof EvidenceError || error instanceof ProjectConfigError) {
    return {
      field: error.field,
      ...(error.field === 'evidence.name' && { reason: 'invalid-value' }),
    }
  }
  return field === 'html.selector'
    ? { field, reason: 'invalid-value' }
    : { field }
}

/** 参数、JSON 与退出码属于入口；业务调用既有服务。 */
export async function operationMain(argv: string[], recording = false) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  process.once('SIGINT', cancel)
  let field = 'cli.input'
  try {
    const parsed = parseCli(argv, recording)
    if (parsed.help) {
      process.stdout.write(`${JSON.stringify(parsed.help)}\n`)
      return
    }
    const { values, positionals } = parsed
    const [command, id, name, encoded] = positionals
    if (command === 'html' && !recording) {
      if ((id !== 'query' && id !== 'content') || positionals.length !== 3) {
        throw new CliError('html.file', positionals.length < 3
          ? 'missing-argument'
          : 'unexpected-argument')
      }
      if (!values.selector?.trim())
        throw new CliError('html.selector', 'invalid-value', 'selector')
      const limit = values.limit === undefined
        ? undefined
        : Number(values.limit)
      if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1))
        throw new CliError('html.limit', 'invalid-value', 'limit')
      field = 'html.file'
      const input = readFileSync(name, 'utf8')
      field = 'html.selector'
      const result = await inspectHtml(id, input, {
        selector: values.selector,
        attr: values.attr,
        within: values.within,
        limit,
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
      throw new CliError('cli.input', 'unexpected-argument')
    }
    const usesTransport = recording || [
      'check',
      'verify',
      'run',
      'record',
      'replay',
    ].includes(command)
    const defaultUA = usesTransport
      ? await loadDefaultUserAgent()
      : undefined
    const options: RunOptions = {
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
      const input = {
        id,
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
      if (values.format === 'evidence') {
        field = 'evidence.import'
        process.stdout.write(`${JSON.stringify(importEvidence(id, values.outdir))}\n`)
        return
      }
      if (values.format !== undefined && values.format !== 'html')
        throw new CliError('cli.option', 'invalid-value', 'format')
      field = 'sample.metadata'
      if (values.status !== undefined && (!Number.isInteger(Number(values.status)) || Number(values.status) < 100 || Number(values.status) > 599))
        throw new CliError('sample.metadata', 'invalid-value', 'status')
      if (values['captured-at'] !== undefined && !Number.isFinite(Date.parse(values['captured-at'])))
        throw new CliError('sample.metadata', 'invalid-value', 'captured-at')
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
        scenarios: values.scenarios
          ? inspectScenarios(id)
          : undefined,
      })}\n`)
      return
    }
    if (command === 'check') {
      field = 'source.id'
      const source = await loadSource(id)
      field = 'scenario.file'
      const result = await checkSource(source, {
        ...options,
        files: values.scenario,
        bookUrl: values['book-url'],
        chapter: values.chapter,
      })
      process.stdout.write(`${JSON.stringify(result)}\n`)
      if (result.status !== 'passed')
        process.exitCode = controller.signal.aborted ? 130 : 1
      return
    }
    if (command === 'verify') {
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
    let sourceId: string
    let operation: Operation
    let args: unknown[]
    let scenario: ReturnType<typeof loadScenario> | undefined
    if (command === 'replay') {
      field = 'scenario.file'
      scenario = loadScenario(id)
      sourceId = scenario.sourceId
      operation = scenario.operation
      args = scenario.args
    }
    else {
      field = 'cli.operation'
      const selected = commandOperation(name ?? '')
      if (!selected)
        throw new CliError('cli.operation', name ? 'unknown-operation' : 'missing-argument')
      operation = selected
      field = 'operation.input'
      let input: unknown
      try {
        input = JSON.parse(encoded ?? '{}')
      }
      catch {
        throw new CliError('operation.input', 'invalid-json')
      }
      args = commandArgs(selected, input)
      sourceId = id
      field = 'scenario.file'
      if (values.scenario)
        scenario = loadScenario(values.scenario[0])
    }
    field = 'source.id'
    const source = await loadSource(sourceId)
    if (operation === 'getfinds' && source.pages && Object.keys(source.pages).length) {
      field = 'pages'
      const [entry] = sourceEntries(SOURCES_DIR, sourceId)
      const inputs = new Set<string>()
      const client = await compilePages(ROOT, join(SOURCES_DIR, entry.file), source, defaultUA!, inputs)
      const files = existsSync(SEEDS_DIR)
        ? readdirSync(SEEDS_DIR)
        : []
      const seeds = new Set(files.filter(file => file.endsWith('.ts')).map(file => resolvePhysical(join(SEEDS_DIR, file))))
      checkSeeds([...inputs], SEEDS_DIR, seeds)
      if (client)
        options.renderPage = pageRenderer(client.code, client.css)
    }
    let path: string | undefined
    let result
    if (values.record || command === 'record') {
      const saved = await recordOperation(source, operation, args, values.outdir!, { ...options, scenario })
      result = saved.result
      path = saved.path
    }
    else {
      result = await runOperation(source, operation, args, { ...options, scenario })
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
    process.stdout.write(`${JSON.stringify({
      version: 1,
      status: 'failed',
      diagnostic: {
        code,
        ...errorDetails(error, field),
      },
    })}\n`)
    process.stderr.write('操作失败。请查看 diagnostic.field，或运行 qysg source help 查看命令和输入。\n')
    process.exitCode = controller.signal.aborted ? 130 : 1
  }
  finally {
    process.removeListener('SIGINT', cancel)
  }
}
