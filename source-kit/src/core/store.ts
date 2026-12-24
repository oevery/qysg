import type { SourceContext } from '../types/runtime.ts'
import { SourceError } from './errors.ts'
import { cacheOperations, commitCache } from './operation.ts'

type StoreContext = Pick<SourceContext, 'cache' | 'require'>
type Snapshot<S> = { readonly [K in keyof S]: Snapshot<S[K]> }
type Patch<S> = Partial<S> | ((current: Snapshot<S>) => Partial<S>)
type Flights = Map<string, Promise<unknown>>

export interface StoreOptions<S extends object> {
  /** 每次初始化或重置时返回一份新的普通对象。 */
  state: () => S
  /** 只持久化选中的 JSON 字段。版本变化时使用默认值。 */
  persist?: {
    pick: readonly (keyof NoInfer<S> & string)[]
    version?: number
  }
}

export type Store<S extends object> = Snapshot<S> & {
  /** 同一实例、同一作用域内串行计算并提交。 */
  $patch: (patch: Patch<S>) => Promise<void>
  /** 移除快照并恢复默认状态，失效旧的在途任务。 */
  $reset: () => Promise<void>
  /** 重新读取持久化字段，保留内存字段。 */
  $reload: () => Promise<void>
  /** 同键共享在途任务。用回调收到的 Store 提交，避免重置后写回旧数据。 */
  $singleFlight: <T>(key: string, run: (current: Store<S>) => Promise<T>, options?: { retryOnOwnerCancel?: boolean }) => Promise<T>
}

interface Entry<S> {
  state: S
  raw: string | null
  queue: Promise<void>
  flights: Flights
  loaded: boolean
  loading?: Promise<void>
}

function interrupted(error: unknown) {
  return error instanceof SourceError && (error.code === 'cancelled' || error.code === 'timeout')
}

// 只有 Store 自己发布的分支可以共享。调用方传入的浅冻结对象仍可能有可变子节点。
const owned = new WeakSet<object>()

function immutable<T>(ctx: StoreContext, value: T, copies?: WeakMap<object, object>): T {
  if (!value || typeof value !== 'object' || owned.has(value))
    return value
  copies ??= new WeakMap()
  const previous = copies.get(value)
  if (previous)
    return previous as T
  const array = Array.isArray(value)
  const prototype = Object.getPrototypeOf(value)
  if (!array && prototype !== Object.prototype && prototype !== null)
    ctx.require(false, 'store.state', 'operation')
  const copy = array
    ? value.slice() as T & object
    : { ...value }
  copies.set(value, copy)
  for (const key of Object.keys(copy) as (keyof T)[])
    copy[key] = immutable(ctx, copy[key], copies)
  owned.add(copy)
  return Object.freeze(copy)
}

/** 在模块级定义一次。每个操作用自己的 ctx 取得共享状态，避免复用旧回调的截止时间。 */
export function defineStore<S extends object>(id: string, options: StoreOptions<S>) {
  if (!id.trim())
    throw new TypeError('store.id')
  const version = options.persist?.version ?? 1
  if (!Number.isSafeInteger(version))
    throw new TypeError('store.version')
  const pick = Array.from(new Set(options.persist?.pick))
  const instances = new WeakMap<StoreContext['cache']['memory'], Map<string, Entry<S>>>()

  function defaults(ctx: StoreContext) {
    const state = options.state()
    if (Object.keys(state).some(key => key.startsWith('$')) || pick.some(key => !Object.hasOwn(state, key)))
      throw new TypeError('store.state')
    return immutable(ctx, state)
  }

  function snapshot(ctx: StoreContext, state: S) {
    const data = Object.fromEntries(pick.map(field => [field, state[field]]))
    try {
      return JSON.stringify({ version, data }, (_, value) => {
        // 避免内存中保留的值在恢复时变成 null 或丢失字段。
        if (value === undefined || typeof value === 'function' || typeof value === 'symbol'
          || (typeof value === 'number' && !Number.isFinite(value))) {
          throw new TypeError('store.snapshot')
        }
        return value
      })
    }
    catch (error) {
      ctx.require(false, 'store.snapshot', 'operation')
      throw error
    }
  }

  function readSnapshot(ctx: StoreContext, raw: string | null): Partial<S> {
    if (!raw)
      return {}
    try {
      const snapshot = JSON.parse(raw)
      if (snapshot.version !== version && Number.isInteger(snapshot.version))
        return {}
      if (snapshot.version !== version || !snapshot.data || typeof snapshot.data !== 'object' || Array.isArray(snapshot.data))
        throw new TypeError('store.snapshot')
      return snapshot.data
    }
    catch {
      ctx.require(false, 'store.snapshot')
      return {}
    }
  }

  async function access(ctx: StoreContext, scope: string, reset: boolean): Promise<Store<S>> {
    ctx.require(true, 'store.init')
    const { memory } = ctx.cache
    const operation = cacheOperations.get(ctx.cache)
    const wait = operation?.wait ?? (<T>(pending: Promise<T>) => pending)
    const stats = operation?.store
    const existing = instances.get(memory)
    const entries = existing ?? new Map<string, Entry<S>>()
    if (!existing)
      instances.set(memory, entries)
    const cached = entries.get(scope)
    if (stats)
      stats[cached ? 'hits' : 'created']++
    const entry: Entry<S> = cached ?? {
      state: defaults(ctx),
      raw: null,
      loaded: !pick.length,
      queue: Promise.resolve(),
      flights: new Map(),
    }
    if (!cached)
      entries.set(scope, entry)
    const key = pick.length
      ? `qysg:store:${JSON.stringify([id, scope])}`
      : ''
    const store = view()

    async function acquire(retry: boolean): Promise<void> {
      const pending = entry.loading
      if (!pending) {
        entry.loading = store.$reload().finally(() => {
          entry.loading = undefined
        })
        return entry.loading
      }
      try {
        await wait(pending)
      }
      catch (error) {
        // 初始化只读。发起者退出后，仍有预算的等待者可合并恢复一次。
        if (!retry || !interrupted(error))
          throw error
        ctx.require(true, 'store.init')
        return acquire(false)
      }
    }

    // 内存更新直接可见。持久化字段一起提交，宿主确认之后再发布。
    async function publish(state: S, reset = false) {
      if (pick.length && (reset || pick.some(field => !Object.is(state[field], entry.state[field])))) {
        const raw = reset
          ? null
          : snapshot(ctx, state)
        const before = entry.loaded
          ? entry.raw
          : await wait(ctx.cache.get(key))
        await commitCache(ctx.cache, key, raw, before || null)
        entry.raw = raw
      }
      if (reset)
        entry.flights = new Map()
      entry.state = state
      entry.loaded = true
    }

    function view(generation?: Flights): Store<S> {
      function check() {
        ctx.require(!generation || generation === entry.flights, 'store.reset', 'cancelled')
      }

      function enqueue(update: () => Promise<void>) {
        async function run() {
          check()
          return update()
        }
        if (!pick.length)
          return run()
        const pending = entry.queue.then(run)
        entry.queue = pending.catch(() => {})
        return wait(pending)
      }

      const store = {
        async $patch(patch: Patch<S>) {
          const input = typeof patch === 'function'
            ? patch
            : immutable(ctx, patch)
          return enqueue(() => {
            const changes = typeof input === 'function'
              ? input(entry.state)
              : input
            if (changes instanceof Promise) {
              void changes.catch(() => {})
              throw new TypeError('store.patch')
            }
            ctx.require(changes && Object.keys(changes).every(field => Object.hasOwn(entry.state, field)), 'store.patch', 'operation')
            return publish(Object.freeze({
              ...entry.state,
              ...immutable(ctx, changes),
            }))
          })
        },
        $reset() {
          return enqueue(() => publish(defaults(ctx), true))
        },
        $reload() {
          return enqueue(async () => {
            if (!pick.length)
              return
            const raw = await wait(ctx.cache.get(key))
            const data = readSnapshot(ctx, raw)
            const initial = entry.loaded
              ? defaults(ctx)
              : entry.state
            const next = { ...entry.state }
            for (const field of pick) {
              next[field] = Object.hasOwn(data, field)
                ? data[field]!
                : initial[field]
            }
            entry.state = immutable(ctx, next)
            entry.raw = raw
            entry.loaded = true
          })
        },
        async $singleFlight<T>(key: string, run: (current: Store<S>) => Promise<T>, { retryOnOwnerCancel = false } = {}): Promise<T> {
          check()
          const flights = entry.flights
          const current = flights.get(key)
          if (current && stats)
            stats.joined++
          if (!current) {
            const pending = wait(Promise.resolve().then(() => run(view(flights))))
            flights.set(key, pending.finally(() => flights.delete(key)))
          }
          try {
            const result = await wait(flights.get(key)!)
            ctx.require(flights === entry.flights, 'store.reset', 'cancelled')
            return result as T
          }
          catch (error) {
            // 只有等待者可以按自己的剩余预算合并补取一次，重置后禁止补取。
            if (current && retryOnOwnerCancel && interrupted(error)) {
              ctx.require(flights === entry.flights, 'store.reset', 'cancelled')
              return store.$singleFlight(key, run)
            }
            throw error
          }
        },
      }
      for (const name of Object.keys(entry.state) as (keyof S & string)[]) {
        Object.defineProperty(store, name, {
          enumerable: true,
          get: () => entry.state[name],
        })
      }
      return store as Store<S>
    }
    if (reset)
      await store.$reset()
    else if (!entry.loaded)
      await acquire(true)
    ctx.require(true, 'store.init')
    return store
  }

  function useStore(ctx: StoreContext, scope = '') {
    return access(ctx, scope, false)
  }

  /** 快照损坏导致无法初始化时，可显式清除指定作用域。 */
  useStore.$reset = async (ctx: StoreContext, scope = '') => {
    await access(ctx, scope, true)
  }
  return useStore
}
