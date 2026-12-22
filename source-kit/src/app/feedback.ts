import type { ErrorContext } from '../types/runtime.ts'
import { SettingsError, SourceError } from '../source-kit/errors.ts'

const requestMs = 10_000
const operationMs = 30_000
const readingInterval = 15_000

const labels = new Map([
  ['search', '搜索'],
  ['getfinds', '发现菜单'],
  ['find', '书单'],
  ['info', '书籍详情'],
  ['chapter', '目录'],
  ['content', '正文'],
  ['getloginurl', '登录页'],
  ['action', '操作'],
])

function reason(error: SourceError) {
  const { field, statusCode } = error.context
  if (field === 'operation.deadline')
    return '操作超时，请稍后重试'
  if (field === 'refreshExplore')
    return '刷新失败，请手动刷新发现页'
  if (field === 'browser.startHtml')
    return '无法打开内置页面，请更新书源或重试'
  if (field === 'browser.start' || field === 'browser.sheet' || field === 'browser.open')
    return '无法打开网页，请重试'
  if (field === 'request.form')
    return '表单处理失败，请重试'
  if (field === 'settings.rollback')
    return '设置状态未确认，请重新打开核对设置'
  if (field === 'cache' || field?.startsWith('cache.'))
    return '无法访问本地设置，请重试'
  if (error.code === 'timeout' || statusCode === 408 || statusCode === 504)
    return '加载超时，请检查网络后重试'
  if (statusCode === 401 || field === 'session.required')
    return '需要登录，请在书源中重新登录'
  if (statusCode === 403)
    return '站点拒绝访问，请检查访问权限或更换线路'
  if (statusCode === 404)
    return '页面不存在，请刷新后重试'
  if (statusCode === 429)
    return '请求过于频繁，请稍后再试'
  if (statusCode && statusCode >= 500)
    return '站点暂时不可用，请稍后再试'
  if (error.code === 'http' && statusCode)
    return `站点返回 HTTP ${statusCode}，请稍后再试`
  if (error.code === 'transport')
    return '连接失败，请检查网络后重试'
  if (error.code === 'response')
    return '站点响应异常，请刷新后重试'
  if (error.code === 'encoding')
    return '文字编码异常，请检查输入或更新书源'
  if (error.code === 'parse')
    return '解析失败，请刷新或更新书源'
  return '加载失败，请重试'
}

/** App 没有提供正文预读标记，详情、目录和正文共用一个提示窗口。 */
export function createFeedback(showToast: (message: string) => void) {
  let nextReadingToast = 0
  return (name: string, env?: unknown) => {
    const label = labels.get(name)
    const quiet = !label || (name === 'search' && env !== 'searchone')
    const reading = name === 'info' || name === 'chapter' || name === 'content'
    let notified = false
    return (message: string | SourceError) => {
      if (quiet || notified || (message instanceof SourceError && message.code === 'cancelled'))
        return
      notified = true
      if (reading) {
        const now = Date.now()
        if (now < nextReadingToast)
          return
        nextReadingToast = now + readingInterval
      }
      if (typeof message === 'string')
        showToast(message)
      else if (message instanceof SettingsError)
        showToast(message.feedback)
      else
        showToast(`${label}：${reason(message)}`)
    }
  }
}

/** 每次 App 回调独立计时。超时只结束本地等待，原生请求可能继续执行。 */
export class AppCall {
  private readonly timers = new Set<ReturnType<typeof setTimeout>>()
  private finished = false
  private deadline?: ReturnType<typeof setTimeout>
  private remaining = operationMs
  private started = 0
  private interactiveCount = 0
  private expire!: () => void

  constructor(private readonly context: ErrorContext) {}

  get active() {
    return !this.finished
  }

  check() {
    if (this.finished)
      throw new SourceError('cancelled', this.context)
  }

  private resume() {
    this.started = Date.now()
    this.deadline = setTimeout(this.expire, this.remaining)
  }

  async run<T>(invoke: () => Promise<T>) {
    const timeout = new Promise<never>((_, reject) => {
      this.expire = () => reject(new SourceError('timeout', { ...this.context, field: 'operation.deadline' }))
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
      clearTimeout(this.deadline)
      for (const timer of this.timers)
        clearTimeout(timer)
      this.timers.clear()
    }
  }

  request<T>(pending: Promise<T>) {
    return this.wait(pending, requestMs, 'request.deadline')
  }

  // 设置操作须在总截止前收到失败，留出时间核对缓存、回滚或提示手动刷新。
  local<T>(pending: Promise<T>, field: 'cache' | 'refreshExplore') {
    const left = this.interactiveCount
      ? this.remaining
      : this.remaining - (Date.now() - this.started)
    const limit = field === 'refreshExplore'
      ? 2000
      : 3000
    return this.wait(pending, Math.max(0, Math.min(limit, left / 2)), field)
  }

  private async wait<T>(pending: Promise<T>, ms: number, field: string) {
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
