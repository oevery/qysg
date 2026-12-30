import type { HttpTransport, RuntimeServices, SearchType, SourceDefinition, TransportOptions, TransportResponse, WebViewOptions } from '../types/index.ts'
import type { ReplayMismatch, RuntimeProfile } from '../types/runtime.ts'
import type { PositionalOperation } from '../types/source.ts'
import type { ReadOperation } from './operation-input.ts'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { Window } from 'happy-dom'
import { APP_OPERATIONS } from '../app/protocol.ts'
import { EncodingError, SourceError } from '../core/errors.ts'
import { DEFAULT_UA, normalizeHeaders, requestHeaders } from '../core/http.ts'
import { contentStats } from '../core/parsing/content.ts'
import { createRuntime } from '../core/runtime.ts'
import { SourceDefinitionError, validateSourceOperations } from '../core/source-definition.ts'
import { isReadOperation, OperationInputError, scenarioInputs } from './operation-input.ts'

export type Operation = PositionalOperation
export interface RequestIdentity {
  method: string
  address: string
  fingerprint: string
  /** 请求体含时间戳或随机数时，离线匹配忽略 body；方法、地址和头仍核对。 */
  dynamicBody?: boolean
}

export interface Exchange {
  request: RequestIdentity
  response: TransportResponse
  charset: string | null
  capturedAt: string | null
}

export interface Scenario {
  initialCache?: Record<string, string>
  version: 1
  sourceId: string
  operation: ReadOperation
  args: unknown[]
  provenance: 'historical' | 'synthetic' | 'recorded'
  exchanges: Exchange[]
}

export interface RunOptions {
  details?: boolean
  profile?: boolean
  scenario?: Scenario
  /** 模拟单源搜索页选中的分类。 */
  searchType?: SearchType
  renderPage?: RuntimeServices['renderPage']
  transport?: HttpTransport
  /** 仅用于非回放执行。场景按 initialCache 创建独立缓存。 */
  cache?: RuntimeServices['cache']
  defaultUA?: string
  network?: boolean
  signal?: AbortSignal
  requestMs?: number
  operationMs?: number
  maxPages?: number
}

export interface RunResult {
  version: 1
  sourceId: string
  operation: Operation
  status: 'success' | 'empty' | 'failed'
  data?: unknown
  profile?: RuntimeProfile
  diagnostic?: ReturnType<SourceError['diagnostic']>
  budget: { requestMs: number, operationMs: number, maxPages: number }
  requests: { requestId: number, method: string, statusCode?: number, ms?: number, responseBytes?: number, match?: RequestIdentity }[]
  exchanges: Exchange[]
}

function createProfile(): RuntimeProfile {
  return {
    durationMs: 0,
    http: {
      requests: 0,
      peak: 0,
      ms: 0,
      responseBytes: 0,
    },
    dom: { parses: 0, clones: 0, ms: 0 },
    content: {
      ...contentStats(),
      html: 0,
      plain: 0,
      ms: 0,
    },
    store: { created: 0, hits: 0, joined: 0 },
    cache: { reads: 0, writes: 0, removals: 0 },
  }
}

/** 地址隐藏查询值。仅动态 POST 省略请求体，方法、完整 URL、头和重定向策略仍参与匹配。 */
export function identifyRequest(method: string, url: string, opts: TransportOptions = {}, defaultUA = DEFAULT_UA): RequestIdentity {
  const headers = method === 'webview'
    ? normalizeHeaders(opts.headers)
    : requestHeaders(url, opts, method === 'post', defaultUA).headers
  const parsed = new URL(url)
  const query = [
    ...parsed.searchParams.keys(),
  ].map(key => `${encodeURIComponent(key)}=[redacted]`).join('&')
  const address = `${parsed.protocol}//${parsed.host}${parsed.pathname}${query
    ? `?${query}`
    : ''}`
  const dynamic = method === 'post' && opts.dynamicBody === true
  const body = method === 'post' && !dynamic
    ? opts.body ?? ''
    : ''
  const canonical = JSON.stringify([
    method,
    url,
    body,
    Object.entries(headers).sort(([a], [b]) => a.localeCompare(b)),
    opts.followRedirects ?? true,
  ])
  return {
    method,
    address,
    fingerprint: createHash('sha256').update(canonical).digest('hex'),
    ...(dynamic
      ? { dynamicBody: true }
      : {}),
  }
}

const DEFAULT_REQUEST_MS = 10000
const DEFAULT_OPERATION_MS = 30000

export function replayTransport(scenario: Scenario, defaultUA = DEFAULT_UA) {
  let index = 0
  let failure: SourceError | undefined
  function mismatch(reason: ReplayMismatch) {
    failure ??= new SourceError('mismatch', {
      sourceId: scenario.sourceId,
      operation: scenario.operation,
      requestId: index + 1,
      field: 'scenario.requests',
      reason,
    })
    return failure
  }
  function match(expected: Exchange | undefined, candidate: RequestIdentity) {
    if (!expected)
      throw mismatch('unexpected-request')
    const request = expected.request
    if (request.method !== candidate.method) {
      if (request.method === 'webview' || candidate.method === 'webview')
        throw mismatch('transport-mismatch')
      throw mismatch('method-mismatch')
    }
    if (request.fingerprint !== candidate.fingerprint) {
      if (request.address && request.address !== candidate.address)
        throw mismatch('address-mismatch')
      throw mismatch('fingerprint-mismatch')
    }
  }
  return {
    async load({ url, script, html, body, headers, capture }: WebViewOptions, requestMs = DEFAULT_REQUEST_MS, operationDeadline = Infinity) {
      const requestDeadline = performance.now() + requestMs
      const deadline = Math.min(requestDeadline, operationDeadline)
      const expected = scenario.exchanges[index]
      const candidate = identifyRequest('webview', url, { headers })
      match(expected, candidate)
      if (!script || html || body || capture)
        throw mismatch('transport-mismatch')
      const requestId = ++index
      function timeout() {
        failure ??= new SourceError('timeout', {
          sourceId: scenario.sourceId,
          operation: scenario.operation,
          requestId,
          field: operationDeadline <= requestDeadline
            ? 'operation.deadline'
            : 'request.deadline',
        })
        return failure
      }
      // 只执行书源提供的同步脚本。样本作为惰性 DOM 解析，页面脚本和资源不加载。
      const page = new Window()
      try {
        const template = page.document.createElement('template')
        template.innerHTML = expected.response.data
        const remaining = Math.ceil(deadline - performance.now())
        if (remaining <= 0)
          throw timeout()
        const value = runInNewContext(script, {
          document: template.content,
          location: new URL(url),
        }, { timeout: remaining })
        if (performance.now() >= deadline)
          throw timeout()
        return value
      }
      catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT')
          throw timeout()
        throw error
      }
      finally {
        await page.happyDOM.close()
      }
    },
    async request(method: 'get' | 'head' | 'post', url: string, opts?: TransportOptions) {
      const expected = scenario.exchanges[index]
      const candidate = identifyRequest(method, url, { ...opts, dynamicBody: expected?.request.dynamicBody }, defaultUA)
      match(expected, candidate)
      index++
      return structuredClone(expected.response)
    },
    finish() {
      if (failure || index !== scenario.exchanges.length)
        throw mismatch('unconsumed-request')
    },
  }
}

/** 对响应字节严格解码，解码失败不变成成功样本。 */
export function networkTransport(defaultUA = DEFAULT_UA): HttpTransport {
  return {
    async request(method, url, opts = {}) {
      const { headers } = requestHeaders(url, opts, method === 'post', defaultUA)
      const res = await fetch(url, {
        method: method.toUpperCase(),
        body: method === 'post'
          ? opts.body
          : undefined,
        headers,
        redirect: opts.followRedirects === false
          ? 'manual'
          : 'follow',
        signal: opts.signal,
      })
      const bytes = new Uint8Array(await res.arrayBuffer())
      const head = new TextDecoder('ascii').decode(bytes.subarray(0, 4096))
      const charset = res.headers.get('content-type')?.match(/charset=["']?([\w-]+)/i)?.[1] ?? head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8'
      let data: string
      try {
        data = new TextDecoder(charset, { fatal: true }).decode(bytes)
      }
      catch { throw new EncodingError() }
      return {
        method,
        data,
        charset,
        body: Buffer.from(bytes).toString('base64'),
        statusCode: res.status,
        statusMessage: res.statusText,
        headers: Object.fromEntries([...res.headers].map(([key, value]) => [
          key,
          [value],
        ])),
      }
    },
  }
}

// 按操作保留结果的对应关系，动态读取的场景也可以通过 operation 收窄。
export type OperationResult<K extends Operation> = RunResult & {
  [P in K]: { operation: P } & (
    | { status: 'failed', data?: never }
    | { status: 'success' | 'empty', data: Awaited<ReturnType<typeof APP_OPERATIONS[P]['execute']>> }
  )
}[K]

/** 从场景读取操作和参数，始终使用场景响应与独立缓存。 */
export function replaySource<K extends ReadOperation>(
  source: SourceDefinition,
  scenario: Scenario & { operation: K },
  options: Omit<RunOptions, 'scenario' | 'transport' | 'network' | 'cache'> = {},
) {
  return runOperation<K>(source, scenario.operation, scenario.args, {
    ...options,
    scenario,
    network: false,
    transport: undefined,
  })
}

/** 默认离线；每次调用独立 DOM，核心不安装 Node 全局对象。 */
export function runOperation<K extends Operation>(source: SourceDefinition, operation: K, args: unknown[], options?: RunOptions): Promise<OperationResult<K>>
export async function runOperation(source: SourceDefinition, operation: Operation, args: unknown[], options: RunOptions = {}): Promise<RunResult> {
  const budget = { requestMs: options.requestMs ?? DEFAULT_REQUEST_MS, operationMs: options.operationMs ?? DEFAULT_OPERATION_MS, maxPages: options.maxPages ?? 100 }
  const started = performance.now()
  const context = { sourceId: source.id, operation }
  const profile = options.profile
    ? createProfile()
    : undefined
  let activeRequests = 0
  const result: RunResult = {
    version: 1,
    ...context,
    status: 'failed',
    budget,
    requests: [],
    exchanges: [],
  }
  let dom: Window | undefined
  let ended = false
  let terminal: SourceError | undefined
  let rejectStop: (reason: SourceError) => void = () => {}
  const stopped = new Promise<never>((_, reject) => {
    rejectStop = reject
  })
  void stopped.catch(() => {})
  const controller = new AbortController()
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const stop = (code: 'timeout' | 'cancelled', field: string, requestId = result.requests.at(-1)?.requestId) => {
    if (!terminal && !ended) {
      terminal = new SourceError(code, { ...context, requestId, field })
      controller.abort()
      rejectStop(terminal)
    }
  }
  const cancel = () => stop('cancelled', 'operation.signal')
  const check = () => {
    if (!ended && performance.now() - started >= budget.operationMs)
      stop('timeout', 'operation.deadline')
    if (terminal)
      throw terminal
    if (ended)
      throw new SourceError('cancelled', context)
  }
  try {
    if (Object.values(budget).some(value => !Number.isFinite(value) || value <= 0 || !Number.isInteger(value)))
      throw new SourceError('operation', { ...context, field: 'budget' })
    validateSourceOperations(source)
    if (!isReadOperation(operation) || typeof source.operations[APP_OPERATIONS[operation].operation] !== 'function')
      throw new SourceError('unsupported', { ...context, field: 'operation' })
    const inputs = scenarioInputs(operation, args)
    if (options.scenario && (options.scenario.sourceId !== source.id || options.scenario.operation !== operation || JSON.stringify(options.scenario.args) !== JSON.stringify(args)))
      throw new SourceError('mismatch', { ...context, field: 'scenario.input' })
    const replay = options.scenario
      ? replayTransport(options.scenario, options.defaultUA)
      : undefined
    const transport = replay ?? options.transport ?? (options.network
      ? networkTransport(options.defaultUA)
      : undefined)
    dom = new Window()
    timers.add(setTimeout(stop, budget.operationMs, 'timeout', 'operation.deadline'))
    options.signal?.addEventListener('abort', cancel, { once: true })
    if (options.signal?.aborted)
      cancel()
    const services: RuntimeServices = {
      document: dom.document as unknown as Document,
      maxPages: budget.maxPages,
      getSearchType: async () => options.searchType ?? 'all',
      renderPage: options.renderPage,
      check,
      wait: pending => Promise.race([pending, stopped]),
      profile,
      cache: options.cache,
      transport: {
        async request(method, url, opts = {}) {
          check()
          const requestId = result.requests.length + 1
          const recorded = options.scenario?.exchanges[requestId - 1]
          const match = identifyRequest(method, url, recorded
            ? { ...opts, dynamicBody: recorded.request.dynamicBody }
            : opts, options.defaultUA)
          const summary: RunResult['requests'][number] = {
            requestId,
            method,
            ...(options.details
              ? { match }
              : {}),
          }
          result.requests.push(summary)
          if (!/^https?:$/.test(new URL(url).protocol) && !replay)
            throw new SourceError('unsupported', { ...context, requestId, field: 'request.protocol' })
          if (!transport)
            throw new SourceError('unsupported', { ...context, requestId, field: 'network.authorization' })
          const requestTimer = setTimeout(stop, budget.requestMs, 'timeout', 'request.deadline', requestId)
          const requestStarted = performance.now()
          if (profile) {
            profile.http.requests++
            profile.http.peak = Math.max(profile.http.peak, ++activeRequests)
          }
          timers.add(requestTimer)
          try {
            const response = await Promise.race([
              transport.request(method, url, { ...opts, signal: controller.signal }),
              stopped,
            ])
            if (performance.now() - requestStarted >= budget.requestMs)
              stop('timeout', 'request.deadline', requestId)
            check()
            if (response) {
              summary.statusCode = response.statusCode
              if (profile && typeof response.data === 'string' && typeof response.body === 'string') {
                summary.responseBytes = response.body
                  ? Buffer.byteLength(response.body, 'base64')
                  : Buffer.byteLength(response.data)
                profile.http.responseBytes += summary.responseBytes
              }
              const charset = response.charset ?? Object.entries(response.headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1]?.[0]?.match(/charset=([\w-]+)/i)?.[1] ?? null
              // 并发响应可能逆序完成，失败请求留下的空位在返回前移除。
              result.exchanges[requestId - 1] = {
                request: match,
                response: structuredClone(response),
                charset,
                capturedAt: recorded
                  ? recorded.capturedAt
                  : new Date().toISOString(),
              }
            }
            return response
          }
          finally {
            if (profile) {
              activeRequests--
              const elapsed = performance.now() - requestStarted
              summary.ms = Number(elapsed.toFixed(3))
              profile.http.ms += elapsed
            }
            clearTimeout(requestTimer)
            timers.delete(requestTimer)
          }
        },
      },
    }
    if (replay) {
      const cache = new Map(Object.entries(options.scenario?.initialCache ?? {}))
      services.cache = {
        get: async key => cache.get(key) ?? null,
        set: async (key, value) => cache.set(key, value),
        remove: async key => cache.delete(key),
      }
      services.browser = {
        async load(input) {
          check()
          const requestId = result.requests.length + 1
          const match = identifyRequest('webview', input.url, { headers: input.headers })
          result.requests.push({
            requestId,
            method: 'webview',
            ...(options.details
              ? { match }
              : {}),
          })
          try {
            const value = await replay.load(input, budget.requestMs, started + budget.operationMs)
            check()
            result.exchanges[requestId - 1] = options.scenario!.exchanges[requestId - 1]
            return value
          }
          catch (error) {
            if (error instanceof SourceError && error.code === 'timeout')
              stop('timeout', error.context.field ?? 'request.deadline', requestId)
            throw error
          }
        },
      }
      services.sessionRequest = async (method, url, _session, opts) => method === 'post'
        ? services.transport.request(method, url, opts)
        : null
    }
    const runtime = createRuntime(source, services)
    result.data = await Promise.race([
      Promise.resolve().then<unknown>(() => APP_OPERATIONS[operation].execute(runtime, inputs)),
      stopped,
    ])
    check()
    replay?.finish()
    if (profile && operation === 'getfinds') {
      // 无法序列化的菜单由 App 契约检查报告，统计开关不改变 Node 操作结果。
      try {
        const menu = APP_OPERATIONS.getfinds.encodeResult(result.data, source) as string
        const entries: { url?: string }[] = JSON.parse(menu)
        const sizes = entries.flatMap(({ url }) => url?.startsWith('data:text/html;base64,')
          ? [
              Buffer.byteLength(url),
            ]
          : [])
        profile.discovery = {
          bytes: Buffer.byteLength(menu),
          pages: sizes.length,
          pageBytes: sizes.reduce((sum, bytes) => sum + bytes, 0),
        }
      }
      catch {
        profile.discovery = undefined
      }
    }
    result.status = (Array.isArray(result.data) && !result.data.length) || result.data === ''
      ? 'empty'
      : 'success'
  }
  catch (error) {
    delete result.data
    const failure = error instanceof SourceError
      ? error
      : new SourceError('operation', {
          ...context,
          field: error instanceof SourceDefinitionError || error instanceof OperationInputError
            ? error.field
            : undefined,
        })
    result.diagnostic = {
      ...(terminal ?? failure).diagnostic(),
      operation,
    }
  }
  finally {
    ended = true
    controller.abort()
    options.signal?.removeEventListener('abort', cancel)
    for (const timer of timers)
      clearTimeout(timer)
    await dom?.happyDOM.close()
  }
  result.exchanges = result.exchanges.filter(Boolean)
  if (profile) {
    profile.durationMs = Number((performance.now() - started).toFixed(3))
    profile.dom.clones += profile.content.clones
    for (const part of [profile.http, profile.dom, profile.content])
      part.ms = Number(part.ms.toFixed(3))
    result.profile = structuredClone(profile)
  }
  return result
}

/** 默认报告不携带操作输入、页面、请求地址/头/体或返回正文。 */
export function summarizeRun(result: RunResult) {
  const { data, exchanges, ...summary } = result
  return { ...summary, responseCount: exchanges.length }
}
