import type { ScopedImport } from 'tsx/esm/api'
import type { ResolvedMeta } from '../types/config.ts'
import type { SourceDefinition } from '../types/index.ts'
import { existsSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { defu } from 'defu'
import * as v from 'valibot'
import { sourceMetaSchema, validateNodeSource } from './schemas.ts'

const ID_PATTERN = /^[a-z\d]+$/i

export async function importMeta(sourceFile: string, load: ScopedImport, defaults: ResolvedMeta): Promise<ResolvedMeta & Pick<SourceDefinition, 'pages'>> {
  const config: SourceDefinition = (await load(pathToFileURL(sourceFile).href, import.meta.url)).default
  const result = v.safeParse(sourceMetaSchema, config, { abortEarly: true })
  if (!result.success) {
    const issue = result.issues[0]
    const key = issue.path?.[0]?.key
    throw new Error(typeof key === 'string'
      ? `元数据 ${key} ${issue.message}`
      : '缺少书源默认导出')
  }
  const meta = result.output
  if (!ID_PATTERN.test(meta.id) || meta.id.toLowerCase() === 'all')
    throw new Error('元数据 id 只能包含字母和数字，且不能为保留名 all')
  validateNodeSource(config)
  return defu(meta, defaults)
}

export function checkSeeds(inputs: string[], directory: string, seedFiles: ReadonlySet<string>) {
  const seedDirectory = resolvePhysical(directory)
  if (inputs.some((input) => {
    const physical = resolvePhysical(input)
    return contains(directory, input) || contains(seedDirectory, physical) || seedFiles.has(physical)
  })) {
    throw new Error('App 书源不能导入 tests/seeds 中的录制种子')
  }
}

export function contains(parent: string, child: string) {
  const path = relative(parent, child)
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path))
}

export function resolvePhysical(path: string) {
  const absolute = resolve(path)
  if (existsSync(absolute))
    return realpathSync(absolute)
  let parent = dirname(absolute)
  while (!existsSync(parent))
    parent = dirname(parent)
  return resolve(realpathSync(parent), relative(parent, absolute))
}
