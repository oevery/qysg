import type { PositionalOperation } from '../types/source.ts'
import * as v from 'valibot'
import { APP_OPERATIONS } from '../app/protocol.ts'
import { objectInput } from './schemas.ts'

const page = v.pipe(v.number(), v.integer(), v.minValue(1))
const schemas = {
  search: v.strictObject({
    keyword: v.string(),
    page,
    env: v.optional(v.string()),
  }),
  info: v.strictObject({
    bookUrl: v.string(),
  }),
  chapter: v.strictObject({
    tocUrl: v.string(),
    bookUrl: v.optional(v.string()),
  }),
  content: v.strictObject({
    chapterId: v.string(),
    bookUrl: v.optional(v.string()),
    index: v.optional(v.pipe(v.number(), v.integer())),
  }),
  getfinds: v.strictObject({}),
  find: v.strictObject({
    url: v.string(),
    page,
  }),
  gethelp: v.strictObject({}),
} satisfies Partial<Record<PositionalOperation, v.StrictObjectSchema<v.ObjectEntries, undefined>>>

export type ReadOperation = keyof typeof schemas
const operations = Object.keys(schemas) as ReadOperation[]

export type ReadOperations = {
  [K in ReadOperation as typeof APP_OPERATIONS[K]['operation']]: K
}

export function isReadOperation(name: string): name is ReadOperation {
  return Object.hasOwn(schemas, name)
}

export const commandOperations = Object.fromEntries(operations.map(operation => [
  APP_OPERATIONS[operation].operation,
  Object.entries(schemas[operation].entries).map(([name, field]) => field.type === 'optional'
    ? `${name}?`
    : name),
]))

export function commandOperation(name: string) {
  return operations.find(operation => APP_OPERATIONS[operation].operation === name)
}

export class OperationInputError extends Error {
  constructor(readonly field: string, readonly reason = 'invalid-value') {
    super(`${field} 无效`)
  }
}

/** 将 CLI 和录制种子的具名输入转为版本 1 的位置参数。 */
export function commandArgs(operation: ReadOperation, input: unknown, inputField = 'operation.input'): unknown[] {
  const schema: v.StrictObjectSchema<v.ObjectEntries, undefined> = schemas[operation]
  const result = v.safeParse(v.pipe(objectInput, schema), input, { abortEarly: true })
  if (!result.success) {
    const key = result.issues[0].path?.[0]?.key
    if (typeof key !== 'string' || !Object.hasOwn(schema.entries, key))
      throw new OperationInputError(inputField)
    const missing = typeof input === 'object' && input !== null && !Object.hasOwn(input, key)
    throw new OperationInputError(`${inputField}.${key}`, missing ? 'missing-argument' : 'invalid-value')
  }
  const args = Object.keys(schema.entries).map(name => result.output[name] ?? null)
  while (args.length > 0 && args.at(-1) === null)
    args.pop()
  return args
}

/** 版本 1 的位置参数和作者输入共用字段顺序、类型和可选性。 */
export function scenarioInputs(operation: ReadOperation, args: unknown[]) {
  const names = Object.keys(schemas[operation].entries)
  if (!Array.isArray(args) || args.length > names.length)
    throw new OperationInputError('scenario.args')
  const values = Array.from(args)
  if (operation === 'content' && values[1] === null)
    values[1] = undefined
  commandArgs(operation, Object.fromEntries(values.map((value, index) => [names[index], value])), 'scenario.args')
  return values
}
