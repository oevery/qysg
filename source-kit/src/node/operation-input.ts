import * as v from 'valibot'
import { APP_OPERATIONS } from '../app/protocol.ts'
import { READ_OPERATIONS } from './run.ts'
import { objectInput } from './schemas.ts'

const page = v.pipe(v.number(), v.integer(), v.minValue(1))
const schemas: Record<typeof READ_OPERATIONS[number], v.StrictObjectSchema<v.ObjectEntries, undefined>> = {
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
}

export const commandOperations = Object.fromEntries(READ_OPERATIONS.map(operation => [
  APP_OPERATIONS[operation].operation,
  Object.entries(schemas[operation].entries).map(([name, field]) => field.type === 'optional'
    ? `${name}?`
    : name),
]))

export function commandOperation(name: string) {
  return READ_OPERATIONS.find(operation => APP_OPERATIONS[operation].operation === name)
}

export class OperationInputError extends Error {
  constructor(readonly field: string) {
    super(`${field} 无效`)
  }
}

/** 将 CLI 和录制种子的具名输入转为版本 1 的位置参数。 */
export function commandArgs(operation: typeof READ_OPERATIONS[number], input: unknown, inputField = 'operation.input'): unknown[] {
  const schema = schemas[operation]
  const result = v.safeParse(v.pipe(objectInput, schema), input, { abortEarly: true })
  if (!result.success) {
    const key = result.issues[0].path?.[0]?.key
    const field = typeof key === 'string' && Object.hasOwn(schema.entries, key)
      ? `.${key}`
      : ''
    throw new OperationInputError(`${inputField}${field}`)
  }
  const args = Object.keys(schema.entries).map(name => result.output[name] ?? null)
  while (args.length > 0 && args.at(-1) === null)
    args.pop()
  return args
}
