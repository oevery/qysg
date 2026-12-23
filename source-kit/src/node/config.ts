import type { ScopedImport } from 'tsx/esm/api'
import type { ProjectConfig, ResolvedMeta } from '../types/config.ts'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { defu } from 'defu'
import { tsImport } from 'tsx/esm/api'
import * as v from 'valibot'
import { DEFAULT_UA } from '../core/http.ts'
import { ROOT } from './paths.ts'
import { objectInput, sourceDefaultEntries } from './schemas.ts'

export type ResolvedConfig = Required<ProjectConfig> & { sourceDefaults: ResolvedMeta }

const defaults: ResolvedMeta = {
  id: '',
  name: '',
  url: '',
  jquery: false,
  cookieJar: true,
  group: '',
  scripts: [],
  enabled: true,
  enabledFind: true,
  enabledHelp: true,
  enabledLogin: false,
  author: '',
}

export class ProjectConfigError extends Error {
  constructor(readonly field: string, cause?: unknown) {
    super(`qysg.config.ts: ${field} 无效`, { cause })
  }
}

function parseBaseUrl(value: string) {
  const url = URL.parse(value)
  if (url && ['http:', 'https:'].includes(url.protocol) && !/[?#]/.test(url.href) && !url.username && !url.password)
    return url.href.replace(/\/+$/, '')
}

function isTimezone(timezone: string) {
  try {
    new Intl.DateTimeFormat('zh-CN', { timeZone: timezone }).resolvedOptions()
    return true
  }
  catch {
    return false
  }
}

const configSchema = v.pipe(objectInput, v.strictObject({
  baseUrl: v.pipe(v.string(), v.transform(parseBaseUrl), v.string()),
  cleanUrls: v.optional(v.boolean(), false),
  homepage: v.optional(v.string()),
  defaultUserAgent: v.optional(v.string()),
  timezone: v.optional(v.pipe(v.string(), v.check(isTimezone))),
  sourceDefaults: v.optional(v.pipe(objectInput, v.strictObject(sourceDefaultEntries))),
}))

function normalizeConfig(config: unknown): ResolvedConfig {
  const result = v.safeParse(configSchema, config, { abortEarly: true })
  if (!result.success) {
    const path = result.issues[0].path?.filter(item => item.type === 'object').map(item => item.key)
    throw new ProjectConfigError(`config.${path?.join('.') || 'default'}`)
  }
  const { baseUrl, homepage = '', defaultUserAgent = DEFAULT_UA, timezone = 'Asia/Shanghai', sourceDefaults } = result.output
  return {
    baseUrl,
    cleanUrls: result.output.cleanUrls,
    homepage,
    defaultUserAgent,
    timezone,
    sourceDefaults: defu(sourceDefaults, defaults),
  }
}

export async function loadProjectConfig(load: ScopedImport = tsImport, root = ROOT): Promise<ResolvedConfig> {
  let config: unknown
  try {
    config = (await load(pathToFileURL(join(root, 'qysg.config.ts')).href, import.meta.url)).default
  }
  catch (cause) {
    throw new ProjectConfigError('config.file', cause)
  }
  return normalizeConfig(config)
}

/** 独立的 Node 操作可在没有构建配置的项目中显式运行。 */
export async function loadDefaultUserAgent() {
  if (existsSync(join(ROOT, 'qysg.config.ts')))
    return (await loadProjectConfig()).defaultUserAgent
  return DEFAULT_UA
}
