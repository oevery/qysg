import type { Find } from '../types/index.ts'
import { settings } from './settings.ts'

const widths = { default: 0, half: 1, full: 3 } as const
type Width = keyof typeof widths
interface ControlOptions {
  title: string
  width?: Exclude<Width, 'full'>
  action?: string
}

function title(title: string): Find {
  return { kind: 'group', title }
}

function group(name: string, entries: readonly Find[]): Find[] {
  return [
    title(name),
    ...entries,
  ]
}

function layout(width?: Width) {
  return width
    ? { width: widths[width] }
    : {}
}

function list(title: string, url: string, width?: Width): Find {
  return {
    kind: 'list',
    title,
    url,
    ...layout(width),
  }
}

function script(title: string, js: string, width?: Width): Find {
  return {
    kind: 'script',
    title,
    js,
    ...layout(width),
  }
}

function webview(title: string, url: string, { width, intercept }: { width?: Width, intercept?: boolean } = {}): Find {
  return {
    kind: 'webview',
    title,
    url,
    ...layout(width),
    intercept,
  }
}

function select<const Options extends readonly string[]>(
  { width = 'default', ...field }: ControlOptions & { options: Options, default: NoInfer<Options[number]> },
) {
  return { ...field, kind: 'select' as const, width: widths[width] }
}

function input({ width = 'default', ...field }: ControlOptions & { default?: string }) {
  return { ...field, kind: 'input' as const, width: widths[width] }
}

function button(title: string, action: string, width: Exclude<Width, 'full'> = 'default'): Find {
  return {
    kind: 'button',
    title,
    action,
    width: widths[width],
  }
}

export const find = {
  group,
  title,
  list,
  script,
  webview,
  select,
  input,
  button,
  settings,
}

/** 保留旧元组写法及省略 width 的列表输出。 */
export function findGroup(title: string, entries: readonly (readonly [string, string])[]): Find[] {
  return group(title, entries.map(([name, url]) => list(name, url)))
}
