import type { SourceDefinition, SourceMethods } from '../types/source.ts'

const authorOperations = new Set(Object.keys({
  search: true,
  getBook: true,
  getChapters: true,
  getContent: true,
  getDiscoveryEntries: true,
  browse: true,
  getHelp: true,
  getLogin: true,
  login: true,
  getSearchFilter: true,
  getDiscoveryFilter: true,
  shouldAllowNavigation: true,
  decryptImage: true,
} satisfies Record<keyof SourceMethods, true>))

const renamedOperations = new Map<string, keyof SourceMethods>([
  ['info', 'getBook'],
  ['chapter', 'getChapters'],
  ['content', 'getContent'],
  ['getfinds', 'getDiscoveryEntries'],
  ['find', 'browse'],
  ['gethelp', 'getHelp'],
  ['getloginurl', 'getLogin'],
  ['filter', 'getSearchFilter'],
  ['findfilter', 'getDiscoveryFilter'],
  ['shouldOverrideUrlLoading', 'shouldAllowNavigation'],
  ['imagedecrypt', 'decryptImage'],
])

export class SourceDefinitionError extends Error {
  constructor(readonly sourceId: string, readonly field: string, readonly replacement?: string) {
    super(`${sourceId}: ${field}${replacement
      ? `，请使用 ${replacement}`
      : ' 无效或不受支持'}`)
    this.name = 'SourceDefinitionError'
  }
}

export function validateSourceOperations(source: SourceDefinition) {
  const { id, operations } = source
  if (source.actions !== undefined && (!source.actions || typeof source.actions !== 'object' || Array.isArray(source.actions)
    || Object.entries(source.actions).some(([name, handler]) => !name.trim() || typeof handler !== 'function'))) {
    throw new SourceDefinitionError(id, 'actions')
  }
  if (!operations || typeof operations !== 'object' || Array.isArray(operations))
    throw new SourceDefinitionError(id, 'operations')
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined)
      continue
    const operation = renamedOperations.get(key) ?? key
    if (authorOperations.has(operation))
      throw new SourceDefinitionError(id, key, `operations.${operation}`)
    if (['pay', 'getttsurl', 'callbackjs'].includes(key))
      throw new SourceDefinitionError(id, key)
  }
  for (const [key, value] of Object.entries(operations)) {
    if (!authorOperations.has(key) || typeof value !== 'function') {
      const replacement = renamedOperations.get(key)
      throw new SourceDefinitionError(id, `operations.${key}`, replacement && `operations.${replacement}`)
    }
  }
}

/**
 * 定义并校验书源操作，提供 `(ctx, input)` 的上下文类型。
 * 定义错误会抛出带字段名的异常。App 注册和本地执行在导入定义后分别装配。
 *
 * @example
 * ```ts
 * export default defineSource({
 *   id: 'demo',
 *   name: '示例',
 *   url: 'https://example.invalid',
 *   operations: {
 *     async getContent(ctx, { chapterId }) {
 *       return (await ctx.http(chapterId)).text
 *     },
 *   },
 * })
 * ```
 */
export function defineSource<PageName extends string = never>(config: SourceDefinition<PageName>): SourceDefinition<PageName> {
  validateSourceOperations(config)
  return config
}
