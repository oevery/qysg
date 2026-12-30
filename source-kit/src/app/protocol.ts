import type { createRuntime } from '../core/runtime.ts'
import type { DebugType, Find, LoginEntry, SourceDefinition, SourceMethods } from '../types/index.ts'
import type { PositionalOperation } from '../types/source.ts'
import { SourceError } from '../core/errors.ts'
import { validateSettings } from '../core/settings.ts'
import { serializeBook } from './output.ts'

/** 原生 text handler 的数值协议只归 App 适配层持有。 */
export type NativeDebugType = 0 | 1 | 2 | 3

export const NATIVE_DEBUG_TYPES = {
  list: 0,
  info: 1,
  chapter: 2,
  content: 3,
} as const satisfies Record<DebugType, NativeDebugType>

type AppResult = string | boolean | number[]

function positionalOperation<K extends keyof SourceMethods, Args extends unknown[]>(
  operation: K,
  input: (...args: Args) => Parameters<SourceMethods[K]>,
  encode: (result: Awaited<ReturnType<SourceMethods[K]>>, source: SourceDefinition) => AppResult,
  fallback: AppResult,
) {
  const execute = (runtime: ReturnType<typeof createRuntime>, args: unknown[]) =>
    runtime.execute(operation, ...input(...args as Args))
  function encodeResult(value: unknown, source: SourceDefinition): AppResult {
    try {
      // 运行时和回放报告均由同一操作产生此值；报告在通用结果字段中擦除类型。
      return encode(value as Awaited<ReturnType<SourceMethods[K]>>, source)
    }
    catch (cause) {
      if (cause instanceof SourceError)
        throw cause
      throw new SourceError('parse', { sourceId: source.id, operation, field: 'app.output' }, cause)
    }
  }
  return {
    operation,
    execute,
    encodeResult,
    async invoke(runtime: ReturnType<typeof createRuntime>, args: unknown[], source: SourceDefinition) {
      return encodeResult(await execute(runtime, args), source)
    },
    fallback,
  }
}

function encodeLogin(entry: LoginEntry | null): string {
  if (entry === null)
    return ''
  if (entry.kind === 'webview')
    return entry.url
  return JSON.stringify(entry.fields.map(({ name, type, action = '' }) => ({ name, action, type })))
}

function json(value: unknown) {
  return JSON.stringify(value)
}

// 纯结果断言只转换菜单字段。App 和 CLI 传入书源，同时检查拦截回调。
export function encodeFinds(entries: Find[], source?: SourceDefinition) {
  validateSettings(entries)
  return json(entries.map((entry) => {
    const { title, width } = entry
    switch (entry.kind) {
      case 'group':
        return { title, url: '' }
      case 'list':
        return {
          title,
          url: entry.url,
          type: 0,
          width,
        }
      case 'script':
        return { title, js: entry.js, type: 0, width }
      case 'select':
      case 'input':
      case 'button': {
        if (width !== undefined && width !== 0 && width !== 1)
          throw new TypeError('find.width')
        const control = { title, width: width ?? 0, action: entry.action }
        if (entry.kind === 'select') {
          return {
            ...control,
            type: 2,
            chars: entry.options,
            default: entry.default,
          }
        }
        if (entry.kind === 'input')
          return { ...control, type: 3, default: entry.default ?? '' }
        return { ...control, type: 4 }
      }
      case 'webview':
        if (entry.intercept && source && typeof source.operations.shouldAllowNavigation !== 'function') {
          throw new SourceError('unsupported', {
            sourceId: source.id,
            operation: 'getDiscoveryEntries',
            field: 'operations.shouldAllowNavigation',
          })
        }
        return {
          title,
          url: entry.url,
          type: 1,
          width,
          useShouldOverrideUrlLoading: entry.intercept,
        }
    }
    throw new TypeError('find.kind')
  }))
}

/** App 回调与版本 1 场景共用的位置参数映射。只有此处声明的 App 回调可安装。 */
export const APP_OPERATIONS = {
  search: positionalOperation('search', (keyword: string, page: number, env?: string) => [
    { keyword, page, env },
  ], books => json(books.map(serializeBook)), '[]'),
  info: positionalOperation('getBook', (bookUrl: string) => [
    { bookUrl },
  ], book => json(serializeBook(book)), '{}'),
  chapter: positionalOperation('getChapters', (tocUrl: string, bookUrl?: string) => [
    { tocUrl, bookUrl },
  ], json, '[]'),
  content: positionalOperation('getContent', (chapterId: string, bookUrl?: string, index?: number) => [
    { chapterId, bookUrl, index },
  ], value => value, ''),
  getfinds: positionalOperation('getDiscoveryEntries', () => [], encodeFinds, '[]'),
  find: positionalOperation('browse', (url: string, page: number) => [
    { url, page },
  ], books => json(books.map(serializeBook)), '[]'),
  gethelp: positionalOperation('getHelp', () => [], value => value, ''),
  getloginurl: positionalOperation('getLogin', () => [], encodeLogin, ''),
  login: positionalOperation('login', () => [], value => value, false),
  filter: positionalOperation('getSearchFilter', () => [], value => value, ''),
  findfilter: positionalOperation('getDiscoveryFilter', (url: string) => [
    { url },
  ], value => value, ''),
  shouldOverrideUrlLoading: positionalOperation('shouldAllowNavigation', (url: string) => [
    { url },
  ], value => value === true, false),
  imagedecrypt: positionalOperation('decryptImage', (url: string, imageBase64: string) => [
    { url, imageBase64 },
  ], (bytes) => {
    if (!(bytes instanceof Uint8Array))
      throw new TypeError('image.bytes')
    return Array.from(bytes)
  }, []),
} satisfies Record<PositionalOperation | 'filter' | 'findfilter' | 'shouldOverrideUrlLoading' | 'imagedecrypt', { operation: keyof SourceMethods }>
