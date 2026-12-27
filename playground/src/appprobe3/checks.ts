import type { SourceContext } from '@oevery/qysg-source-kit'
import { readContent, readTextContent, SourceError } from '@oevery/qysg-source-kit'
import { endpoint, hasBridge, hostChecks, nativeHttp, query, site, summary } from './host.ts'

export const origin = 'https://appprobe3.invalid'
export const revision = '20261227-2'
export const sampleRoot = `${origin}/${revision}`
export const bookAddress = (id: number) => `${sampleRoot}/book/${id}`
export const routes = {
  main: '主源自检',
  network: '主源联网对照',
  settings: '设置回传',
  direct: 'A 发现直开',
  full: 'B 按钮全屏',
  sheet: 'C 按钮半屏',
  url: 'D URL 半屏',
  detail: 'E 简介书评',
  end: 'F 章末 SVG',
  bubble: 'G 行内气泡',
  related: 'H 详情全屏',
  cache: '先读缓存',
  delay: '延迟 500ms',
  request: '发现 · 联网后开半屏',
  introRequest: '简介 · 联网后开半屏',
}
export type Route = keyof typeof routes
export interface Input {
  route: Route | 'report'
  started?: number
  opened?: number
  before?: Result[]
  environment?: Result[]
  report?: string
}
export const key = (id: string) => `appprobe3.log.${revision}.${id}`
type Context = Pick<SourceContext, 'parsePage' | 'require' | 'http' | 'cache'>
export interface Result { label: string, value: string }
export interface PageRecord {
  at: string
  rows: Result[]
  environment: Result[]
}
export const line = (row: Result) => `${row.label}  ${row.value}`
export const isIssue = (value: string) => /^(?:不支持|调用失败|待人工确认)/.test(value)

export function failure(error: unknown) {
  if (error instanceof SourceError) {
    const { field, statusCode } = error.context
    if (field === 'browser.startHtml.detached')
      return '调用失败 · 全屏回传超时，页面仍在运行 · browser.startHtml.detached'
    if (field === 'browser.busy')
      return '调用失败 · 已有全屏，开页被拦截 · browser.busy'
    return ['调用失败', error.code, field, statusCode].filter(Boolean).join(' · ')
  }
  if (error instanceof Error) {
    const method = [
      'getRootNode',
      'cloneNode',
      'contains',
      'matches',
      'callHandler',
    ].find(name => error.message.includes(name))
    return ['调用失败', error.name, method].filter(Boolean).join(' · ')
  }
  return `调用失败 · 拒绝 · ${typeof error}`
}

export async function timed(run: () => Promise<string>, limit = 12000) {
  const start = Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const result = await Promise.race([
      run(),
      new Promise<string>((resolve) => {
        // eslint-disable-next-line e18e/prefer-timer-args -- 轻悦主源计时器不会转发额外参数。
        timer = setTimeout(() => resolve('调用失败 · 超时'), limit)
      }),
    ])
    return `${result} · ${Date.now() - start}ms`
  }
  catch (error) {
    return `${failure(error)} · ${Date.now() - start}ms`
  }
  finally {
    clearTimeout(timer)
  }
}

export function check(run: () => boolean | string) {
  try {
    const value = run()
    return typeof value === 'string'
      ? value
      : value ? '通过' : '调用失败 · 结果不符'
  }
  catch (error) {
    return failure(error)
  }
}

export function environment(ctx: Context): Result[] {
  const rows: Result[] = []
  function add(label: string, run: () => boolean | string) {
    rows.push({
      label,
      value: check(run),
    })
  }
  const sample = '<p>甲</p><p>乙</p><img src="/v3.png"><p>丙</p>'
  add('getRootNode', () => typeof ctx.parsePage(sample).raw!.getRootNode === 'function' || '不支持')
  add('图文 · SDK', () => {
    const page = ctx.parsePage(sample)
    const text = readContent(ctx, page, page, { imageLayout: 'block', baseUrl: origin })
    return text === [
      '甲',
      '乙',
      `<img src="${origin}/v3.png" />`,
      '丙',
    ].join('\r\n\r\n')
  })
  add('纯文本', () => readTextContent(ctx, '甲\n乙') === '甲\r\n乙')
  add('SDK clone', () => ctx.parsePage(sample).clone().findAll('p').length === 3)
  add('cloneNode', () => {
    const root = ctx.parsePage(sample).raw!
    return typeof root.cloneNode === 'function'
      ? root.cloneNode(true).textContent === '甲乙丙'
      : '不支持'
  })
  add('contains', () => {
    const el = ctx.parsePage(sample).raw!
    return typeof el.contains === 'function'
      ? el.contains(el.firstChild)
      : '不支持'
  })
  add('matches', () => ctx.parsePage(sample).find('p').matches('p'))
  add('TextEncoder', () => typeof TextEncoder === 'function'
    ? new TextEncoder().encode('中').length === 3
    : '不支持')
  add('TextDecoder', () => typeof TextDecoder === 'function'
    ? new TextDecoder().decode(new Uint8Array([65])) === 'A'
    : '不支持')
  hostChecks(add)
  return rows
}

export async function cacheTest(ctx: Context) {
  const marker = `appprobe3.test.${Date.now()}${Math.random()}`
  await ctx.cache.set(marker, 'v3')
  try {
    return await ctx.cache.get(marker) === 'v3'
      ? '通过'
      : '调用失败 · 回读不符'
  }
  finally {
    await ctx.cache.remove(marker)
  }
}

export async function sdk(ctx: Context) {
  const api = ctx.http.create({ baseUrl: new URL('/api/v1/', site).href })
  if (api.url('/comments', query) !== endpoint)
    return '调用失败 · 请求地址不符'
  const response = await api('/comments', { query })
  return summary(response.statusCode, response.text)
}

export async function runMain(ctx: Context, online: boolean) {
  const rows = [
    {
      label: '主源桥接',
      value: hasBridge()
        ? '通过'
        : '不支持',
    },
    { label: '主源缓存', value: await timed(() => cacheTest(ctx), 2600) },
  ]
  if (online) {
    rows.push({ label: 'SDK HTTP', value: await timed(() => sdk(ctx)) })
    rows.push({ label: '原生 http', value: await timed(nativeHttp) })
  }
  return rows
}
