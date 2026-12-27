import type { ErrorContext } from '../types/runtime.ts'
import { SettingsError, SourceError } from '../core/errors.ts'

export const operationMs = 60_000
const feedbackInterval = 15_000

function actionableMessage(error: SourceError, action: boolean) {
  if (error instanceof SettingsError)
    return error.feedback
  const { field, statusCode } = error.context
  if (field === 'settings.rollback')
    return '设置状态未确认，请重新打开核对设置'
  if (field === 'refreshExplore')
    return '刷新失败，请手动刷新发现页'
  if (field === 'browser.startHtml.detached')
    return
  if (field === 'browser.startHtml')
    return '无法打开内置页面，请更新书源或重试'
  if (field === 'browser.start' || field === 'browser.sheet' || field === 'browser.open')
    return '无法打开网页，请重试'
  if (statusCode === 401 || field === 'session.required')
    return '需要登录，请在书源中重新登录'
  if (statusCode === 429)
    return '请求过于频繁，请稍后再试'
  if (action)
    return '操作失败，请重试'
}

/** App 自行展示加载结果。预读没有单独标记，按提示内容去重。 */
export function createFeedback(showToast: (message: string) => void) {
  const recent = new Map<string, number>()
  return (name: string, env?: unknown) => {
    const quiet = name === 'search'
      ? env !== 'searchone'
      : ![
          'getfinds',
          'find',
          'info',
          'chapter',
          'content',
          'getloginurl',
          'action',
        ].includes(name)
    let notified = false
    return (message: string | SourceError) => {
      if (quiet || notified || (message instanceof SourceError && message.code === 'cancelled'))
        return
      const text = typeof message === 'string'
        ? message
        : actionableMessage(message, name === 'action')
      if (!text)
        return
      notified = true
      if (name !== 'action') {
        const now = Date.now()
        for (const [key, expires] of recent) {
          if (expires <= now)
            recent.delete(key)
        }
        if (recent.has(text))
          return
        recent.set(text, now + feedbackInterval)
      }
      showToast(text)
    }
  }
}

/** 每次 App 回调独立计时。超时只结束本地等待，原生请求可能继续执行。 */
export class AppCall {
  readonly pendingRequests = new Set<number>()
  private readonly timers = new Set<ReturnType<typeof setTimeout>>()
  private finished = false
  private deadline?: ReturnType<typeof setTimeout>
  private remaining = operationMs
  private started = 0
  private interactiveCount = 0
  private expire!: () => void
  private stopped?: Promise<never>
  private cancelWait?: (error: SourceError) => void

  constructor(private readonly context: ErrorContext) {}

  get active() {
    return !this.finished
  }

  check() {
    if (this.finished)
      throw new SourceError('cancelled', this.context)
  }

  /** 共享工作不能无限占用下一次回调的初始化或写入队列。沿用当前回调的截止时间。 */
  wait<T>(pending: Promise<T>) {
    this.stopped ??= new Promise<never>((_, reject) => {
      this.cancelWait = reject
    })
    return Promise.race([pending, this.stopped])
  }

  private resume() {
    this.started = Date.now()
    this.deadline = setTimeout(this.expire, this.remaining)
  }

  async run<T>(invoke: () => Promise<T>) {
    const timeout = new Promise<never>((_, reject) => {
      this.expire = () => {
        const context = { ...this.context, field: 'operation.deadline' }
        if (this.pendingRequests.size === 1)
          context.requestId = this.pendingRequests.values().next().value
        reject(new SourceError('timeout', context))
      }
      this.resume()
    })
    try {
      return await Promise.race([
        invoke(),
        timeout,
      ])
    }
    finally {
      this.finished = true
      this.cancelWait?.(new SourceError('cancelled', this.context))
      clearTimeout(this.deadline)
      for (const timer of this.timers)
        clearTimeout(timer)
      this.timers.clear()
    }
  }

  // 设置操作须在总截止前收到失败，留出时间核对缓存、回滚或提示手动刷新。
  async local<T>(pending: Promise<T>, field: 'cache' | 'refreshExplore') {
    const left = this.interactiveCount
      ? this.remaining
      : this.remaining - (Date.now() - this.started)
    const limit = field === 'refreshExplore'
      ? 2000
      : 3000
    const ms = Math.max(0, Math.min(limit, left / 2))
    let timer: ReturnType<typeof setTimeout>
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new SourceError('timeout', { ...this.context, field })), ms)
      this.timers.add(timer)
    })
    try {
      return await Promise.race([pending, timeout])
    }
    finally {
      clearTimeout(timer!)
      this.timers.delete(timer!)
    }
  }

  // 编辑设置、登录及查看评论的时间由用户决定。
  async interactive<T>(open: () => Promise<T>) {
    if (this.interactiveCount++ === 0) {
      clearTimeout(this.deadline)
      this.remaining = Math.max(0, this.remaining - (Date.now() - this.started))
    }
    try {
      return await open()
    }
    finally {
      if (--this.interactiveCount === 0 && !this.finished)
        this.resume()
    }
  }
}
