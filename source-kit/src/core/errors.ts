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

/** 仅由设置动作附加固定文案，原始异常仍只用于诊断。 */
export class SettingsError extends SourceError {
  constructor(cause: SourceError, readonly feedback: string) {
    super(cause.code, cause.context, cause)
  }
}

/** 仅提交方知道写入前的值，普通缓存调用不会自行重放写入。 */
export class PendingCacheWrite extends SourceError {
  constructor(cause: SourceError, readonly restoreIfLate: (before: string | null) => void) {
    super(cause.code, cause.context, cause)
  }
}
