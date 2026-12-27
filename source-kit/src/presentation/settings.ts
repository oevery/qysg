import type { Settings, SettingsGroup, SettingsValues } from '../core/settings.ts'
import type { PageRequest, SourceContext } from '../types/index.ts'
import { SettingsError, SourceError } from '../core/errors.ts'
import { commitSettings, snapshot } from '../core/settings.ts'

type Condition<T extends Settings> = { [K in keyof T]: { key: K & string, value: SettingsValues<T>[K] } }[keyof T]

type InputControl = {
  required?: boolean
  placeholder?: string
} & ({ type?: 'text' | 'number', format?: never } | { type: 'url', format?: 'https-origin' })

type Control<F, C> = {
  hint?: string
  when?: C
} & (F extends { kind: 'select' } ? { type?: 'select' | 'switch' } : InputControl)

export interface OpenSettingsOptions<T extends Settings> {
  title: string
  page: string
  theme?: PageRequest['theme']
  panels?: { id: string, label: string, fields: (keyof T & string)[] }[]
  descriptions?: Partial<Record<keyof T, Record<string, string>>>
  savedMessage?: (values: SettingsValues<T>) => string
  controls?: { [K in keyof T]?: Control<T[K], Condition<T>> }

  /** 返回可公开显示的业务错误，空值表示通过。 */
  validate?: (values: SettingsValues<T>) => string | undefined
}

const formats = {
  'https-origin': {
    pattern: /^https:\/\/[^/?#@\s\\]+\/?$/i.source,
    message: '请填写 HTTPS 根地址，去掉路径、账号和参数',
  },
  'url': {
    pattern: /^https?:\/\//i.source,
    message: '请填写以 https:// 或 http:// 开头的有效网址',
  },
  'number': {
    pattern: /^-?(?:\d+|\d*\.\d+)(?:e[+-]?\d+)?$/i.source,
    message: '请输入有效数字',
  },
}

function resolveFields<T extends Settings>(fields: Settings, options: OpenSettingsOptions<T>) {
  if (options.panels) {
    const ids = new Set<string>()
    const remaining = new Set(Object.keys(fields))
    for (const { id, fields: names } of options.panels) {
      if (!id.trim() || ids.has(id) || names.some(name => !remaining.delete(name)))
        throw new TypeError('settings.panels')
      ids.add(id)
    }
    if (!ids.size || remaining.size)
      throw new TypeError('settings.panels')
  }
  return Object.entries(fields).map(([name, item]) => {
    const control = options.controls?.[name] ?? {}
    const { when, type, hint } = control
    const required = 'required' in control && control.required
    const placeholder = 'placeholder' in control
      ? control.placeholder
      : undefined
    const rule = type === 'url'
      ? formats[control.format ?? 'url']
      : type === 'number'
        ? formats.number
        : undefined
    if (type === 'switch' && (item.kind !== 'select' || item.options.length !== 2))
      throw new TypeError('settings.switch')
    const choices = type === 'switch' && item.kind === 'select'
      ? item.options
      : undefined
    return {
      item,
      hint,
      placeholder,
      config: {
        name,
        title: item.title,
        when,
        type,
        required,
        choices,
        rule,
        initial: item.default ?? '',
      },
    }
  })
}

type Field = ReturnType<typeof resolveFields>[number]
export interface SettingsInput {
  title: string
  fields: (Field & { descriptions?: Record<string, string> })[]
  values: Record<string, string>
  panels?: { id: string, label: string, fields: string[] }[]
  marker: string
}

export function fieldError({ required, rule, type }: Field['config'], value: string) {
  if (required && !value.trim())
    return '请填写此项'
  if (rule && value) {
    try {
      if (!new RegExp(rule.pattern, 'i').test(value) || (type === 'url'
        ? !new URL(value).hostname
        : !Number.isFinite(Number(value)))) {
        return rule.message
      }
    }
    catch {
      return rule.message
    }
  }
  return ''
}

function parseResult<T extends Settings>(body: string, marker: string, fields: Field[], original: SettingsValues<T>) {
  const match = body.match(new RegExp(`<span[^>]* id="${marker}"[^>]*>([^<]*)</span>`))
  if (!match?.[1])
    return
  if (match[1] === 'reset')
    return 'reset'
  // 恢复后继续编辑时，隐藏字段以默认值为基准。
  const fromDefaults = match[1].startsWith('reset:')
  let draft: Record<string, string>
  try {
    draft = JSON.parse(decodeURIComponent(fromDefaults
      ? match[1].slice('reset:'.length)
      : match[1]))
  }
  catch {
    return
  }
  if (!draft || typeof draft !== 'object' || Array.isArray(draft) || Object.keys(draft).length !== fields.length)
    return
  // 可见性始终基于同一份草稿，恢复隐藏值时不改变其他字段的判断依据。
  const values = { ...draft }
  for (const { item, config } of fields) {
    const { name, when, initial } = config
    const value = draft[name]
    if (!Object.hasOwn(draft, name) || typeof value !== 'string')
      return
    if (item.kind === 'select' && !item.options.includes(value))
      return
    if (when && draft[when.key] !== when.value) {
      values[name] = fromDefaults ? initial : original[name]
      continue
    }
    if (fieldError(config, value))
      return
    if (!value)
      values[name] = initial
  }
  return values as SettingsValues<T>
}

/** 前台设置页。网页确认后校验并回读本组缓存，刷新失败不重放写入。 */
export async function openSettings<T extends Settings, Name extends string>(ctx: SourceContext<Name>, group: SettingsGroup<T>, options: OpenSettingsOptions<T> & { page: NoInfer<Name> }) {
  const marker = `qysg-${Date.now()}-${Math.random().toString(36).slice(2)}`
  let message = '读取设置失败，请重试'
  try {
    const { values, raw } = await snapshot(ctx, group.fields)
    message = '打开设置失败，请重试'
    const fields = resolveFields(group.fields, options)
    const body = await ctx.page.open(options.page, {
      title: options.title,
      theme: options.theme,
      input: {
        title: options.title,
        marker,
        panels: options.panels,
        values,
        fields: fields.map(field => ({ ...field, descriptions: options.descriptions?.[field.config.name] })),
      },
    })
    // macOS 轻悦时光 294 点击 × 时返回字符串 "null"。
    if (!body || body === 'null')
      return 'cancelled'
    const result = parseResult<T>(body, marker, fields, values)
    if (!result) {
      ctx.notify('设置内容无效，请检查后重试')
      return 'invalid'
    }
    if (result !== 'reset') {
      const error = options.validate?.(result)
      if (error) {
        ctx.notify(error)
        return 'invalid'
      }
    }
    // 提交阶段由原生恢复与网页保存共用的写入逻辑处理错误。
    message = ''
    const committed = await commitSettings(ctx, group.fields, result, raw)
    if (!committed) {
      ctx.notify('设置已变化，请重新打开')
      return 'conflict'
    }
    const saved = result === 'reset'
      ? '已恢复默认'
      : '设置已保存'
    let feedback = `${saved}，当前列表可手动刷新`
    try {
      feedback = options.savedMessage?.(committed) ?? feedback
    }
    catch {
      // 自定义文案失败时保留默认成功提示。
    }
    try {
      await ctx.refreshExplore()
    }
    catch {
      feedback = `${saved}，请手动刷新发现页`
    }
    ctx.notify(feedback)
    return result === 'reset'
      ? 'reset'
      : 'saved'
  }
  catch (error) {
    if (error instanceof SourceError && error.context.field === 'browser.startHtml.detached')
      throw new SettingsError(error, '设置已超时，修改未保存，请关闭后稍等几秒重新打开')
    if (message && error instanceof SourceError)
      throw new SettingsError(error, message)
    throw error
  }
}
