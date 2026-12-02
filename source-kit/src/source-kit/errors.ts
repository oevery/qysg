import type { ErrorContext, SourceErrorCode } from '../types/runtime.ts'

export class SourceError extends Error {
  constructor(
    readonly code: SourceErrorCode,
    readonly context: ErrorContext,
    cause?: unknown,
  ) {
    super(code, { cause })
    this.name = 'SourceError'
  }

  /** 不输出原生异常、URL、正文或 headers，避免诊断泄露凭据。 */
  diagnostic() {
    return { code: this.code, ...this.context }
  }
}

export class EncodingError extends Error {
  constructor() {
    super('unsupported encoding or unrepresentable input')
    this.name = 'EncodingError'
  }
}
