import type { SourceDefinition, TestSeeds } from '../types/index.ts'
import type { Operation, RunOptions } from './run.ts'
import type { SourceEntry } from './source-entries.ts'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { safeParse } from 'valibot'
import { APP_OPERATIONS } from '../app/protocol.ts'
import { SourceDefinitionError } from '../core/source-definition.ts'
import { commandArgs } from './operation-input.ts'
import { FIXTURES_DIR, SEEDS_DIR, SOURCES_DIR } from './paths.ts'
import { summarizeRun } from './run.ts'
import { recordOperation } from './samples.ts'
import { objectInput, validateNodeSource } from './schemas.ts'
import { sourceEntries } from './source-entries.ts'

const seedOperations = [
  'search',
  'info',
  'chapter',
  'content',
  'find',
] as const
const seedEntries = seedOperations.map(operation =>
  [APP_OPERATIONS[operation].operation, operation] as const satisfies readonly [keyof TestSeeds, Operation])

export async function loadSource(id: string): Promise<SourceDefinition> {
  const [entry] = sourceEntries(SOURCES_DIR, id)
  if (entry?.id !== id)
    throw new Error('没有找到指定书源')
  return loadEntry(entry)
}

async function loadEntry({ id, file }: SourceEntry): Promise<SourceDefinition> {
  if (!/^[a-z0-9]+$/i.test(id))
    throw new Error('非法源 ID')
  const source = (await import(pathToFileURL(join(SOURCES_DIR, file)).href)).default
  if (source?.id !== id)
    throw new Error('源身份或内部操作无效')
  validateNodeSource(source)
  return source
}

/** 种子文件只由 Node 的批量录制入口加载，仍调用实际书源请求路径。 */
export async function seedInputs(id: string, required: boolean): Promise<[Operation, unknown[]][]> {
  const file = join(SEEDS_DIR, `${id}.ts`)
  if (!required && !existsSync(file))
    return []
  let input: unknown
  try {
    input = (await import(pathToFileURL(file).href)).default
  }
  catch {
    throw new SourceDefinitionError(id, 'testSeeds.file', `tests/seeds/${id}.ts`)
  }
  const parsed = safeParse(objectInput, input)
  if (!parsed.success)
    throw new SourceDefinitionError(id, 'testSeeds')
  const seeds = parsed.output
  for (const name of Object.keys(seeds)) {
    if (seedEntries.some(([author]) => author === name))
      continue
    const replacement = seedEntries.find(([, operation]) => operation === name)?.[0]
    throw new SourceDefinitionError(id, `testSeeds.${name}`, replacement && `testSeeds.${replacement}`)
  }
  return seedEntries.filter(([name]) => seeds[name] !== undefined)
    .map(([name, operation]) => [
      operation,
      commandArgs(operation, seeds[name], `testSeeds.${name}`),
    ])
}

/** 默认不授权网络；命令入口显式传 network:true。失败返回非成功报告。 */
export async function recordSources(targetId?: string, options: RunOptions & { outputDir?: string } = {}) {
  const entries = sourceEntries(SOURCES_DIR, targetId)
  if (targetId && entries[0]?.id !== targetId)
    throw new Error('没有找到指定书源')
  const records = []
  for (const entry of entries) {
    if (options.signal?.aborted)
      break
    const { id } = entry
    const source = await loadEntry(entry)
    for (const [operation, args] of await seedInputs(id, targetId === id)) {
      if (options.signal?.aborted)
        break
      const { result, path } = await recordOperation(source, operation, args, join(options.outputDir ?? FIXTURES_DIR, id, 'recordings'), options)
      records.push({
        ...summarizeRun(result),
        path,
      })
    }
  }
  return records
}
