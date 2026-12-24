// @vitest-environment node
import type { RuntimeServices } from '../../src/testing.ts'
import { afterEach, expect, it, vi } from 'vitest'
import { installApp } from '../../src/app/install.ts'
import { defineSource, defineStore, SourceError } from '../../src/index.ts'
import { createRuntime } from '../../src/testing.ts'

const meta = { id: 'counter', name: '计数', url: 'https://example.invalid' }
const useCount = defineStore('counter', {
  state: () => ({ count: 0, label: '初始', temporary: '' }),
  persist: {
    pick: ['count', 'label'],
    version: 2,
  },
})
const counter = defineSource({
  ...meta,
  operations: {
    async getContent(ctx, { chapterId, bookUrl }) {
      const store = await useCount(ctx, bookUrl)
      if (chapterId === 'increment')
        await store.$patch(state => ({ count: state.count + 1 }))
      if (chapterId === 'change')
        await store.$patch({ count: 5, label: '新', temporary: '本地' })
      if (chapterId === 'local')
        await store.$patch({ temporary: '本地' })
      if (chapterId === 'reset')
        await store.$reset()
      if (chapterId === 'reload')
        await store.$reload()
      return [store.count, store.label, store.temporary].join('/')
    },
  },
})
const transport = {
  async request() { throw new Error('unexpected HTTP') },
}

function client(cache: RuntimeServices['cache']) {
  const runtime = createRuntime(counter, { transport, cache })
  return (chapterId: string, bookUrl = 'a') => runtime.execute('getContent', { chapterId, bookUrl })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('未配置持久化时按实例和作用域隔离，内存提交无需宿主服务', async () => {
  const useMemory = defineStore('views', {
    state: () => ({ views: 0 }),
  })
  const source = defineSource({
    ...meta,
    operations: {
      async getContent(ctx, { chapterId }) {
        const store = await useMemory(ctx, chapterId)
        await store.$patch({ views: store.views + 1 })
        return String(store.views)
      },
    },
  })
  const runtime = createRuntime(source, { transport })
  const a = { chapterId: 'a' }
  expect(await runtime.execute('getContent', a)).toBe('1')
  expect(await runtime.execute('getContent', a)).toBe('2')
  expect(await runtime.execute('getContent', { chapterId: 'b' })).toBe('1')
  expect(await createRuntime(source, { transport }).execute('getContent', a)).toBe('1')
})

it('app 回调共用一次初始化，16 路函数更新串行提交，重装只恢复选定字段', async () => {
  const values = new Map<string, string>()
  const callHandler = vi.fn(async (name: string, key: string, value: string) => {
    if (name === 'cache.get')
      return values.get(key) ?? ''
    if (name === 'cache.set')
      values.set(key, value)
    if (name === 'cache.remove')
      values.delete(key)
    return null
  })
  function install() {
    const target = {
      flutter_inappwebview: { callHandler },
    }
    vi.stubGlobal('window', target)
    installApp(counter)
    return (target as typeof target & { content: (id: string, scope?: string) => Promise<string> }).content
  }
  const read = install()
  await Promise.all(Array.from({ length: 16 }, () => read('increment')))
  expect(await read('peek')).toBe('16/初始/')
  expect(callHandler.mock.calls.filter(([name]) => name === 'cache.get')).toHaveLength(1)
  expect(await read('local')).toBe('16/初始/本地')
  expect(callHandler.mock.calls.filter(([name]) => name === 'cache.set')).toHaveLength(16)
  expect(await read('change')).toBe('5/新/本地')
  expect(callHandler.mock.calls.filter(([name]) => name === 'cache.set')).toHaveLength(17)
  expect(JSON.parse([
    ...values.values(),
  ][0])).toEqual({
    version: 2,
    data: { count: 5, label: '新' },
  })
  const other = install()
  expect(await other('peek')).toBe('5/新/')
  expect(await other('peek', 'b')).toBe('0/初始/')
  expect(await other('increment')).toBe('6/新/')
  expect(await read('reload')).toBe('6/新/本地')
  expect(await read('reset')).toBe('0/初始/')
  expect(await install()('peek')).toBe('0/初始/')
  expect(values.size).toBe(0)
})

it('读取失败允许重试，版本变化恢复默认，写入失败不发布半份状态也不阻断后续更新', async () => {
  const get = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('{').mockResolvedValueOnce('{"version":2,"data":[]}').mockResolvedValueOnce('{"version":1,"data":{"count":99}}')
  const set = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(null)
  const read = client({ get, set })
  await expect(read('peek')).rejects.toMatchObject({ code: 'transport' })
  await expect(read('peek')).rejects.toMatchObject({
    code: 'parse',
    context: { field: 'store.snapshot' },
  })
  await expect(read('peek')).rejects.toMatchObject({
    code: 'parse',
    context: { field: 'store.snapshot' },
  })
  expect(await read('peek')).toBe('0/初始/')
  await expect(read('change')).rejects.toMatchObject({ code: 'transport' })
  expect(await read('increment')).toBe('1/初始/')
})

it('宿主确认写入后回调结束，已提交的值仍同步到实例内存', async () => {
  let cancelled = false
  let raw: string | null = null
  const cache = {
    async get() { return raw },
    async set(_key: string, value: string) {
      raw = value
      cancelled = true
    },
  }
  const runtime = createRuntime(counter, {
    transport,
    cache,
    check() {
      if (cancelled)
        throw new SourceError('cancelled', { sourceId: meta.id, operation: 'getContent' })
    },
  })
  const read = (chapterId: string) => runtime.execute('getContent', { chapterId, bookUrl: 'a' })
  await expect(read('increment')).rejects.toMatchObject({ code: 'cancelled' })
  cancelled = false
  expect(await read('peek')).toBe('1/初始/')
  expect(await client(cache)('peek')).toBe('1/初始/')
})

it('合法联合类型可跨实例恢复，损坏快照能在初始化前显式清除', async () => {
  const useIdentity = defineStore('identity', {
    state: () => ({ id: '' as string | number }),
    persist: {
      pick: ['id'],
    },
  })
  let raw: string | null = null
  const cache = {
    async get() { return raw },
    async set(_key: string, value: string) { raw = value },
    async remove() { raw = null },
  }
  const source = defineSource({
    ...meta,
    operations: {
      async getContent(ctx, { chapterId }) {
        if (chapterId === 'reset')
          await useIdentity.$reset(ctx)
        const store = await useIdentity(ctx)
        if (chapterId === 'save')
          await store.$patch({ id: 123 })
        return JSON.stringify(store.id)
      },
    },
  })
  const read = (chapterId: string) => createRuntime(source, { transport, cache }).execute('getContent', { chapterId })
  expect(await read('save')).toBe('123')
  expect(await read('restore')).toBe('123')
  raw = '{'
  await expect(read('restore')).rejects.toMatchObject({
    context: { field: 'store.snapshot' },
  })
  expect(raw).toBe('{')
  expect(await read('reset')).toBe('""')
  expect(raw).toBeNull()
})

it('状态更新保护嵌套字段，拒绝会被 JSON 静默改写的数据', async () => {
  const input = Object.freeze({
    sizes: [4],
  })
  const failed = {
    sizes: [5],
  }
  const useOptions = defineStore('options', {
    state: () => ({
      expiresAt: null as Date | null,
      preferences: {
        sizes: [1],
      },
    }),
    persist: {
      pick: ['preferences', 'expiresAt'],
    },
  })
  const source = defineSource({
    ...meta,
    operations: {
      async getContent(ctx, { chapterId }) {
        const store = await useOptions(ctx)
        if (chapterId === 'copy')
          await store.$patch({ preferences: input })
        if (chapterId === 'fail')
          await store.$patch({ preferences: failed })
        if (chapterId === 'date') {
          await store.$patch({
            expiresAt: new Date(0),
          })
        }
        if (chapterId === 'invalid') {
          await store.$patch({
            preferences: {
              sizes: [Number.NaN],
            },
          })
        }
        if (chapterId === 'mutate') {
          await store.$patch((state) => {
            Object.assign(state.preferences.sizes, { 0: 2 })
            return {}
          })
        }
        if (chapterId === 'valid') {
          await store.$patch(state => ({
            preferences: {
              sizes: [...state.preferences.sizes, 3],
            },
          }))
        }
        return store.preferences.sizes.join(',')
      },
    },
  })
  const set = vi.fn(async () => null)
  const runtime = createRuntime(source, {
    transport,
    cache: {
      get: async () => null,
      set,
    },
  })
  const read = (chapterId: string) => runtime.execute('getContent', { chapterId })
  await expect(read('mutate')).rejects.toMatchObject({ code: 'parse' })
  await expect(read('invalid')).rejects.toMatchObject({
    code: 'operation',
    context: { field: 'store.snapshot' },
  })
  await expect(read('date')).rejects.toMatchObject({
    code: 'operation',
    context: { field: 'store.state' },
  })
  expect(set).not.toHaveBeenCalled()
  expect(await read('valid')).toBe('1,3')
  expect(set).toHaveBeenCalledOnce()
  expect(await read('copy')).toBe('4')
  input.sizes.push(8)
  expect(await read('peek')).toBe('4')
  set.mockRejectedValueOnce(new Error('offline'))
  await expect(read('fail')).rejects.toMatchObject({ code: 'transport' })
  failed.sizes.push(9)
  expect(await read('peek')).toBe('4')
})

it.each([
  {
    kind: 'content',
    ms: 60000,
    next: 'reset',
    expected: '0/初始/',
  },
  {
    kind: 'action',
    ms: 3000,
    next: 'change',
    expected: '5/新/',
  },
  {
    kind: 'cancel',
    ms: 0,
    next: 'reload',
    expected: '5/原值/',
  },
])('$kind 中断后，$next 等待迟到写入和补偿，跨实例恢复一致', async ({ kind, ms, next, expected }) => {
  vi.useFakeTimers()
  const before = '{"version":2,"data":{"count":5,"label":"原值"}}'
  let snapshot = before
  const started = Promise.withResolvers<void>()
  const late = Promise.withResolvers<void>()
  const rollback = Promise.withResolvers<void>()
  let first = true
  const callHandler = async (name: string, _key: string, value: string) => {
    if (name === 'cache.get')
      return snapshot
    if (name === 'cache.set' || name === 'cache.remove') {
      const saved = name === 'cache.remove'
        ? ''
        : value
      if (first) {
        first = false
        started.resolve()
        await late.promise
      }
      if (saved === before)
        await rollback.promise
      snapshot = saved
    }
    return null
  }
  const source = defineSource({
    ...meta,
    operations: counter.operations,
    actions: {
      async save(ctx, mode) {
        const store = await useCount(ctx)
        if (mode === 'cancel') {
          await Promise.all([
            store.$reset(),
            started.promise.then(() => { throw new Error('parallel action failed') }),
          ])
        }
        else {
          await store.$patch({ count: 10 })
        }
      },
    },
  })
  function install() {
    const target = {
      flutter_inappwebview: { callHandler },
    }
    vi.stubGlobal('window', target)
    installApp(source)
    return target as typeof target & {
      content: (id: string) => Promise<string>
      qysgAction: (input: string) => Promise<void>
    }
  }
  const app = install()
  const update = kind === 'content'
    ? app.content('increment')
    : app.qysgAction(encodeURIComponent(JSON.stringify(['save', kind])))
  if (ms)
    await vi.advanceTimersByTimeAsync(ms)
  await update
  const local = app.content('local')
  const delivered = vi.fn()
  const result = app.content(next).then(delivered)
  // 提前结束时，原生删除可以紧跟在动作返回后完成。
  late.resolve()
  await vi.advanceTimersByTimeAsync(0)
  expect(await local).toBe('5/原值/本地')
  expect(delivered).not.toHaveBeenCalled()
  rollback.resolve()
  await result
  expect(delivered).toHaveBeenCalledWith(next === 'reset'
    ? expected
    : `${expected}本地`)
  expect(await install().content('peek')).toBe(expected)
})
