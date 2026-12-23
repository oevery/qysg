import type { SourceDefaults } from '../types/config.ts'
import type { SourceDefinition } from '../types/source.ts'
import * as v from 'valibot'
import { SourceDefinitionError, validateSourceOperations } from '../core/source-definition.ts'

// Valibot 的 object 和 strictObject 也接受数组。
export const objectInput = v.custom<Record<string, unknown>>(value => !!value && typeof value === 'object' && !Array.isArray(value))

export const sourceDefaultEntries = {
  jquery: v.optional(v.boolean('必须为布尔值')),
  cookieJar: v.optional(v.boolean('必须为布尔值')),
  group: v.optional(v.string('必须为字符串')),
  scripts: v.optional(v.array(v.string('必须为字符串数组'), '必须为字符串数组')),
  enabled: v.optional(v.boolean('必须为布尔值')),
  enabledFind: v.optional(v.boolean('必须为布尔值')),
  enabledHelp: v.optional(v.boolean('必须为布尔值')),
  enabledLogin: v.optional(v.boolean('必须为布尔值')),
  author: v.optional(v.string('必须为字符串')),
} satisfies Record<keyof SourceDefaults, v.GenericSchema>

const nonBlank = v.pipe(v.string('必须为非空字符串'), v.check(value => value.trim().length > 0, '必须为非空字符串'))

export const sourceMetaSchema = v.pipe(objectInput, v.object({
  pages: v.optional(v.record(v.string(), nonBlank)),
  id: nonBlank,
  name: nonBlank,
  url: nonBlank,
  ...sourceDefaultEntries,
}))

export function validateNodeSource(source: SourceDefinition) {
  if (Object.hasOwn(source, 'testSeeds'))
    throw new SourceDefinitionError(source.id, 'testSeeds', `tests/seeds/${source.id}.ts`)
  validateSourceOperations(source)
}
