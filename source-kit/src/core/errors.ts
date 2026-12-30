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

export function accessMessage({ statusCode, field }: ErrorContext) {
  if (statusCode === 401 || field === 'session.required')
    return '需要登录，请在书源中重新登录'
  if (statusCode === 429)
    return '请求过于频繁，请稍后再试'
}

export class EncodingError extends Error {
  constructor() {
    super('unsupported encoding or unrepresentable input')
    this.name = 'EncodingError'
  }
}

export class CacheRollbackError extends Error {}

/** 仅由设置动作附加固定文案，原始异常仍只用于诊断。 */
export class SettingsError extends SourceError {
  constructor(cause: SourceError, readonly feedback: string) {
    super(cause.code, cause.context, cause)
  }
}
