import type { Settings, SettingsGroup, SettingsValues } from '../core/settings.ts'
import type { SourceContext } from '../types/index.ts'
import type { Fragment, Slot } from './fragment.ts'
import type { UiPageOptions } from './page.ts'
import { SettingsError, SourceError } from '../core/errors.ts'
import { commitSettings, snapshot } from '../core/settings.ts'
import { button, notice, row } from './components.ts'
import { divider, field, form, input, select, toggle } from './form.ts'
import { html } from './fragment.ts'
import { page } from './page.ts'

type Condition<T extends Settings> = { [K in keyof T]: { key: K & string, value: SettingsValues<T>[K] } }[keyof T]

type InputControl = {
  required?: boolean
  placeholder?: string
} & ({ type?: 'text' | 'number', format?: never } | { type: 'url', format?: 'https-origin' })

type Control<F, C> = {
  hint?: string
  when?: C
} & (F extends { kind: 'select' } ? { type?: 'select' | 'switch' } : InputControl)

export interface OpenSettingsOptions<T extends Settings> extends UiPageOptions {
  savedMessage?: (values: SettingsValues<T>) => string
  controls?: { [K in keyof T]?: Control<T[K], Condition<T>> }
  layout?: (fields: { [K in keyof T]: Fragment }) => Slot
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

function renderField({ item, hint, placeholder, config }: Field, value: string) {
  const { name, type, required } = config
  if (item.kind === 'select') {
    if (type === 'switch') {
      if (item.options.length !== 2)
        throw new TypeError('settings.switch')
      return field('', toggle({ name, label: item.title, checked: value === item.options[1] }), { hint })
    }
    const options = Object.fromEntries(item.options.map(option => [option, option]))
    const picker = select({
      name,
      label: item.title,
      options,
      value,
      showSingle: true,
    })
    return field(item.title, picker, { hint })
  }
  if (type === 'select' || type === 'switch')
    throw new TypeError('settings.input')
  return field(item.title, input({
    name,
    type,
    value,
    required,
    placeholder,
  }), { hint })
}

// 只在独立网页内运行。每次修改先清空旧结果，避免无效草稿提交上一次有效值。
const client = `
const result = document.getElementById(marker)
const root = result.closest('form')
const actions = root.querySelector('[data-settings-actions]')
const reset = actions.querySelector('[data-action="reset"]')
const status = actions.querySelector('[role="status"]')
const elements = fields.map(({name}) => root.elements.namedItem(name))
let fromDefaults = false
function collect() {
  return Object.fromEntries(fields.map(({name, choices}, i) => {
    const el = elements[i]
    return [name, choices ? choices[Number(el.checked)] : el.value]
  }))
}
function update() {
  result.textContent = ''
  const values = collect()
  let firstError = ''
  fields.forEach(({when, name, title, type, required, rule}, i) => {
    const el = elements[i]
    const box = (el.closest ? el : el[0]).closest('fieldset')
    box.hidden = !!when && values[when.key] !== when.value
    const value = values[name]
    let error = ''
    if (!box.hidden) {
      if (required && !value.trim()) error = '请填写此项'
      else if (rule && value) {
        try {
          if (!new RegExp(rule.pattern, 'i').test(value) ||
              (type === 'url' ? !new URL(value).hostname : !Number.isFinite(Number(value)))) error = rule.message
        } catch { error = rule.message }
      }
      if (el.validity?.badInput) error = rule?.message || '请检查输入格式'
    }
    box.querySelector('[role="alert"]').textContent = error
    if (el.setAttribute) el.setAttribute('aria-invalid', String(!!error))
    if (error && !firstError) firstError = '请检查「' + title + '」：' + error
  })
  status.textContent = firstError || '点右上角 ✓ 保存，关闭则放弃修改'
  if (!firstError) result.textContent = (fromDefaults ? 'reset:' : '') + encodeURIComponent(JSON.stringify(values))
}
reset.addEventListener('click', () => {
  fromDefaults = true
  fields.forEach(({initial, choices}, i) => {
    const el = elements[i]
    if (choices) el.checked = initial === choices[1]
    else if (el[0]?.type === 'radio') {
      for (const radio of el) radio.checked = radio.value === initial
    }
    else el.value = initial
  })
  update()
  result.textContent = 'reset'
  status.textContent = '已填入默认值，点右上角 ✓ 确认恢复'
})
root.addEventListener('input', update)
root.addEventListener('change', update)
update()
`

function documentHtml<T extends Settings>(fields: Field[], values: SettingsValues<T>, options: OpenSettingsOptions<T>, marker: string) {
  const parts = Object.fromEntries(fields.map(field => [
    field.config.name,
    renderField(field, values[field.config.name]),
  ])) as { [K in keyof T]: Fragment }
  const content = options.layout
    ? options.layout(parts)
    : Object.values<Fragment>(parts)
  const config = JSON.stringify({
    fields: fields.map(field => field.config),
    marker,
  }).replace(/</g, '\\u003c')
  return page({
    ...options,
    body: form([
      content,
      divider(),
      html(`<div data-settings-actions>${row([
        button('恢复默认', { action: 'reset' }),
        notice(''),
      ])}</div>`),
      html(`<span hidden id="${marker}"></span>`),
    ]),
    script: `(({ fields, marker }) => { ${client} })(${config});\n${options.script ?? ''}`,
  })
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
    const { name, when, required, rule, type, initial } = config
    const value = draft[name]
    if (!Object.hasOwn(draft, name) || typeof value !== 'string')
      return
    if (item.kind === 'select' && !item.options.includes(value))
      return
    if (when && draft[when.key] !== when.value) {
      values[name] = fromDefaults ? initial : original[name]
      continue
    }
    if (required && !value.trim())
      return
    if (!value)
      values[name] = initial
    if (rule && value) {
      try {
        if (!new RegExp(rule.pattern, 'i').test(value))
          return
        if (type === 'url'
          ? !new URL(value).hostname
          : !Number.isFinite(Number(value))) {
          return
        }
      }
      catch {
        return
      }
    }
  }
  return values as SettingsValues<T>
}

/** 前台设置页。网页确认后校验并回读本组缓存，刷新失败不重放写入。 */
export async function openSettings<T extends Settings>(ctx: SourceContext, group: SettingsGroup<T>, options: OpenSettingsOptions<T>) {
  const marker = `qysg-${Date.now()}-${Math.random().toString(36).slice(2)}`
  let message = '读取设置失败，请重试'
  try {
    const { values, raw } = await snapshot(ctx, group.fields)
    message = '打开设置失败，请重试'
    const fields = resolveFields(group.fields, options)
    const body = await ctx.browser.startHtml({
      title: options.title,
      html: documentHtml<T>(fields, values, options, marker),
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
    if (message && error instanceof SourceError)
      throw new SettingsError(error, message)
    throw error
  }
}
