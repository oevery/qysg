import type { Find, SourceContext } from '../types/index.ts'
import { CacheRollbackError, SettingsError, SourceError } from './errors.ts'
import { commitCache, restoreCache } from './operation.ts'

type SettingsContext = Pick<SourceContext, 'cache' | 'require'>
type Setting = Extract<Find, { kind: 'select' | 'input' }>
export type Settings = Record<string, Setting>
export type SettingsValues<T extends Settings> = {
  [K in keyof T]: T[K] extends { kind: 'select' } ? T[K]['options'][number] : string
}

type FixedField<F> = F extends Setting ? { readonly [K in keyof F]: Readonly<F[K]> } : never

export interface SettingsGroup<T extends Settings> {
  readonly fields: { readonly [K in keyof T]: FixedField<T[K]> }
  read: (ctx: SettingsContext) => Promise<SettingsValues<T>>
  entries: (ctx: SettingsContext) => Promise<Find[]>
  reset: (ctx: SettingsContext) => Promise<SettingsValues<T>>
}

type Raw = Record<string, string | null>

/** 同组设置与直接构造的发现菜单共用原生标题键约束。 */
export function validateSettings(entries: readonly Find[]) {
  const titles = new Set<string>()
  for (const entry of entries) {
    if (entry.kind !== 'select' && entry.kind !== 'input')
      continue
    if (!entry.title.trim() || entry.title === 'LoginInfo' || titles.has(entry.title))
      throw new TypeError('find.title')
    titles.add(entry.title)
    if (entry.kind === 'select' && (!entry.options.includes(entry.default) || entry.options.includes('')))
      throw new TypeError('find.options')
  }
}

export function settings<const T extends Settings>(definition: T): SettingsGroup<T> {
  validateSettings(Object.values(definition))
  const fields = Object.freeze(Object.fromEntries(Object.entries(definition).map(([key, field]) => {
    const copy = field.kind === 'select'
      ? {
          ...field,
          options: Object.freeze([...field.options]),
        }
      : { ...field }
    return [
      key,
      Object.freeze(copy),
    ]
  }))) as SettingsGroup<T>['fields']

  async function read(ctx: SettingsContext) {
    return (await snapshot(ctx, fields)).values
  }

  return Object.freeze({
    fields,
    read,
    async entries(ctx: SettingsContext) {
      const values = await read(ctx)
      return Object.entries(fields).map(([key, field]) => ({ ...field, default: values[key] }))
    },
    reset(ctx: SettingsContext) {
      return commitSettings(ctx, fields, 'reset')
    },
  })
}

// 网页编辑期间不占用队列。业务读取可以并行，跨过提交时整组重读。
const queues = new WeakMap<Settings, Promise<void>>()

export async function snapshot<T extends Settings>(ctx: SettingsContext, fields: T) {
  for (;;) {
    const pending = queues.get(fields)
    if (pending)
      await pending
    const result = await readSnapshot(ctx, fields)
    if (pending === queues.get(fields))
      return result
  }
}

/** 提交内部直接读取，原始值用于冲突检测与回滚。 */
async function readSnapshot<T extends Settings>(ctx: SettingsContext, fields: T) {
  const entries = Object.entries(fields)
  const raw: Raw = Object.fromEntries(await Promise.all(entries.map(async ([key, field]) => {
    const value = await ctx.cache.get(field.title)
    ctx.require(value == null || typeof value === 'string', 'find.value', 'response')
    return [key, value] as const
  })))
  const values = Object.fromEntries(entries.map(([key, field]) => {
    const value = raw[key]
    if (!value || (field.kind === 'select' && !field.options.includes(value)))
      return [key, field.default ?? '']
    return [key, value]
  })) as SettingsValues<T>
  return { raw, values }
}

export function commitSettings<T extends Settings>(ctx: SettingsContext, fields: T, result: 'reset'): Promise<SettingsValues<T>>
export function commitSettings<T extends Settings>(ctx: SettingsContext, fields: T, result: SettingsValues<T> | 'reset', original: Raw): Promise<SettingsValues<T> | false>
export function commitSettings<T extends Settings>(ctx: SettingsContext, fields: T, result: SettingsValues<T> | 'reset', original?: Raw) {
  const previous = queues.get(fields) ?? Promise.resolve()
  const pending = previous.then(() => writeSettings(ctx, fields, result, original))
  queues.set(fields, pending.then(() => {}, () => {}))
  return pending
}

async function writeSettings<T extends Settings>(ctx: SettingsContext, fields: T, result: SettingsValues<T> | 'reset', original?: Raw) {
  const entries = Object.entries(fields)
  const current = await readSnapshot(ctx, fields)
  const { raw } = current
  if (original && entries.some(([key]) => original[key] !== raw[key]))
    return false as const
  const changed: { title: string, before: string | null, after: string | null }[] = []
  try {
    for (const [key, item] of entries) {
      const value = result === 'reset'
        ? null
        : result[key]
      if (value === raw[key] || (result !== 'reset' && value === current.values[key]))
        continue
      await commitCache(ctx.cache, item.title, value, raw[key])
      changed.push({ title: item.title, before: raw[key], after: value })
    }
    const saved = await readSnapshot(ctx, fields)
    for (const [key, item] of entries) {
      const expected = result === 'reset'
        ? item.default ?? ''
        : result[key]
      ctx.require(saved.values[key] === expected, 'settings.verify', 'response')
      if (result === 'reset')
        ctx.require(!saved.raw[key], 'settings.reset', 'response')
    }
    return saved.values
  }
  catch (error) {
    const restored = await Promise.allSettled(changed.map(({ title, before, after }) =>
      restoreCache(ctx.cache, title, after, before)))
    const rollbackFailed = error instanceof SourceError && error.cause instanceof CacheRollbackError
    if (rollbackFailed || restored.some(item => item.status === 'rejected'))
      ctx.require(false, 'settings.rollback', 'response')
    if (error instanceof SourceError) {
      const feedback = error.code === 'timeout'
        ? '保存结果未确认，请重新打开核对设置'
        : '保存设置失败，请重试'
      throw new SettingsError(error, feedback)
    }
    throw error
  }
}
