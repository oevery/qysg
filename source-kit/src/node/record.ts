import type { SourceDefinition } from '../types/index.ts'
import type { Operation, RunOptions } from './run.ts'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { FIXTURES_DIR, SOURCES_DIR } from './paths.ts'
import { summarizeRun } from './run.ts'
import { recordOperation } from './samples.ts'

export async function loadSource(id: string): Promise<SourceDefinition> {
  if (!/^[a-z0-9]+$/i.test(id))
    throw new Error('非法源 ID')
  const source = (await import(pathToFileURL(join(SOURCES_DIR, `${id}.ts`)).href)).default
  if (source?.id !== id || !source.operations)
    throw new Error('源身份或内部操作无效')
  return source
}

/** testSeeds 仅提供操作输入，忽略旧 URL/body 请求模板，不复制站点请求算法。 */
export function seedInputs(source: SourceDefinition): Partial<Record<Operation, unknown[]>> {
  const seeds = source.testSeeds
  if (!seeds)
    return {}
  return {
    ...(seeds.search ? { search: [seeds.search.key ?? '我的', seeds.search.page ?? 1] } : {}),
    ...Object.fromEntries((['info', 'chapter', 'content'] as const).filter(name => seeds[name]).map(name => [name, [seeds[name]]])),
    ...(seeds.find ? { find: [seeds.find, 1] } : {}),
  }
}

/** 默认不授权网络；命令入口显式传 network:true。失败返回非成功报告。 */
export async function recordSources(targetId?: string, options: RunOptions & { outputDir?: string } = {}) {
  const files = readdirSync(SOURCES_DIR).filter(file => file.endsWith('.ts')).sort()
  if (targetId && !files.includes(`${targetId}.ts`))
    throw new Error('没有找到指定书源')
  const records = []
  for (const file of files) {
    if (options.signal?.aborted)
      break
    const id = file.slice(0, -3)
    if (targetId && id !== targetId)
      continue
    const source = await loadSource(id)
    for (const [operation, args] of Object.entries(seedInputs(source))) {
      if (options.signal?.aborted)
        break
      const { result, path } = await recordOperation(source, operation as Operation, args, join(options.outputDir ?? FIXTURES_DIR, id, 'recordings'), options)
      records.push({ ...summarizeRun(result), path })
    }
  }
  return records
}
