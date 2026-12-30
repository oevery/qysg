import type { Expectation } from './node/evidence.ts'
import type { ReadOperations } from './node/operation-input.ts'
import type { OperationResult, RunResult as Report, RunOptions } from './node/run.ts'
import type { Book } from './types/models.ts'
import type { SourceDefinition, SourceMethods } from './types/source.ts'
import { serializeBook } from './app/output.ts'
import { encodeFinds } from './app/protocol.ts'
import { checkExpectation as checkAppExpectation } from './node/evidence.ts'
import { commandArgs, commandOperation, OperationInputError } from './node/operation-input.ts'
import { runOperation } from './node/run.ts'

export { Http } from './app/bridge.ts'
export { createRuntime } from './core/runtime.ts'
export { checkContentExpectation, scenarioEvidence } from './node/evidence.ts'
export { identifyRequest, replaySource, replayTransport, summarizeRun } from './node/run.ts'
export type { Exchange, RequestIdentity, RunOptions, Scenario } from './node/run.ts'
export { loadScenario } from './node/samples.ts'
export type { HttpTransport, RuntimeServices, TransportOptions, TransportResponse } from './types/index.ts'
export type { RuntimeProfile } from './types/runtime.ts'

/** 允许直接传入 runSource/replaySource 的 data，也接受已解析的 App 结果。 */
export function checkExpectation(value: unknown, expectation: Expectation) {
  const { operation } = expectation
  if (operation === 'getfinds' && Array.isArray(value) && value[0]?.kind)
    value = JSON.parse(encodeFinds(value))
  else if (operation === 'info' && value && typeof value === 'object')
    value = serializeBook(value as Book)
  else if ((operation === 'search' || operation === 'find') && Array.isArray(value))
    value = value.map(serializeBook)
  checkAppExpectation(value, expectation)
}

export type Operation = keyof ReadOperations
export type RunResult<K extends Operation = Operation> = OperationResult<ReadOperations[K]>

// 元组联合约束操作与输入的配对，签名中的 K 用于推导返回类型。
type RunArgs = {
  [K in Operation]: [
    name: K,
    input: Parameters<SourceMethods[K]> extends [] ? Record<string, never> : Parameters<SourceMethods[K]>[0],
    options?: RunOptions,
  ]
}[Operation]

/** 输入固定在第三位，无参操作传 {}。 */
export function runSource<K extends Operation>(source: SourceDefinition, ...args: RunArgs & [K, ...unknown[]]): Promise<RunResult<K>>
export async function runSource(source: SourceDefinition, name: string, input: unknown, options?: RunOptions): Promise<Report> {
  const operation = commandOperation(name)
  if (!operation)
    throw new OperationInputError('operation')
  return runOperation(source, operation, commandArgs(operation, input), options)
}
