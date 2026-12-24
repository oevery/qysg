// @vitest-environment node
import type { SourceContext } from '../../src/index.ts'
import { afterEach, expect, it, vi } from 'vitest'
import { installApp } from '../../src/app/install.ts'
import { defineSource, defineStore, SourceError } from '../../src/index.ts'
import { createRuntime } from '../../src/testing.ts'

const meta = { id: 'tasks', name: '并发', url: 'https://example.invalid' }
const transport = {
  async request() { throw new Error('unexpected HTTP') },
}

async function execute(run: (ctx: SourceContext) => Promise<void>, check?: () => void) {
  const source = defineSource({
    ...meta,
    operations: {
      async getContent(ctx) {
        await run(ctx)
        return ''
      },
    },
  })
  await createRuntime(source, { transport, check }).execute('getContent', { chapterId: 'chapter' })
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('并行任务按输入顺序分批启动，倒序完成时仍保序', async () => {
  await execute(async (ctx) => {
    const first = Promise.withResolvers<number>()
    const order: number[] = []
    const results = ctx.parallel([4, 3, 2, 1], async (value, index) => {
      order.push(index)
      return index === 0
        ? first.promise
        : value
    }, { concurrency: 2 })
    await Promise.resolve()
    expect(order).toEqual([0, 1])
    first.resolve(4)
    expect(await results).toEqual([4, 3, 2, 1])
    expect(order).toEqual([0, 1, 2, 3])
    expect(await ctx.parallel([], () => 1)).toEqual([])
    for (const concurrency of [0, -1, 1.5, Infinity]) {
      await expect(ctx.parallel([1], () => 'a', { concurrency })).rejects.toMatchObject({
        code: 'operation',
        context: { field: 'parallel.concurrency' },
      })
    }
  })
})

it('批次失败或操作取消后停止派发，原始错误可见', async () => {
  let cancelled = false
  const seen: number[] = []
  await expect(execute(async (ctx) => {
    const cause = new Error('source')
    await expect(ctx.parallel([1, 2, 3], async (value) => {
      seen.push(value)
      if (value === 2)
        throw cause
    }, { concurrency: 2 })).rejects.toBe(cause)
    await ctx.parallel([4, 5], (value) => {
      seen.push(value)
      cancelled = true
    }, { concurrency: 1 })
  }, () => {
    if (cancelled)
      throw new SourceError('cancelled', { sourceId: meta.id, operation: 'getContent' })
  })).rejects.toMatchObject({ code: 'cancelled' })
  expect(seen).toEqual([1, 2, 4])
})

const useStore = defineStore('tasks', {
  state: () => ({ count: 0 }),
})

it('单次在途任务按键和作用域合并，失败和成功都会释放', async () => {
  await execute(async (ctx) => {
    const store = await useStore(ctx)
    const same = await useStore(ctx)
    const other = await useStore(ctx, 'other')
    const task = vi.fn(async () => 'ok')
    const results = await Promise.all([
      store.$singleFlight('a', task),
      same.$singleFlight('a', task),
      store.$singleFlight('b', task),
      other.$singleFlight('a', task),
    ])
    expect(results).toEqual(['ok', 'ok', 'ok', 'ok'])
    expect(task).toHaveBeenCalledTimes(3)
    const cause = new Error('source')
    const fail = vi.fn(async () => {
      throw cause
    })
    const failed = await Promise.allSettled([
      store.$singleFlight('a', fail),
      store.$singleFlight('a', fail),
    ])
    expect(fail).toHaveBeenCalledOnce()
    expect(failed).toEqual(Array.from({ length: 2 }, () => ({ status: 'rejected', reason: cause })))
    expect(await store.$singleFlight('a', task)).toBe('ok')
    expect(task).toHaveBeenCalledTimes(4)
  })
})

it('重置使旧任务的提交失效，迟到结束不移除新任务', async () => {
  await execute(async (ctx) => {
    const store = await useStore(ctx)
    const old = Promise.withResolvers<void>()
    const next = Promise.withResolvers<string>()
    const previous = store.$singleFlight('read', async (current) => {
      await old.promise
      await current.$patch({ count: 10 })
    })
    await store.$reset()
    const fresh = store.$singleFlight('read', () => next.promise)
    old.resolve()
    await expect(previous).rejects.toMatchObject({ code: 'cancelled' })
    const joined = store.$singleFlight('read', async () => 'wrong')
    next.resolve('new')
    expect(await Promise.all([fresh, joined])).toEqual(['new', 'new'])
    expect(store.count).toBe(0)
  })
})

it('初始化和共享任务超时可重试，同键写入在自己的预算内等待原生完成', async () => {
  vi.useFakeTimers()
  const useCount = defineStore('durable', {
    state: () => ({ count: 0 }),
    persist: {
      pick: ['count'],
    },
  })
  const hanging = Promise.withResolvers<null>()
  const get = vi.fn().mockReturnValueOnce(hanging.promise).mockResolvedValue(null)
  const set = vi.fn().mockReturnValueOnce(hanging.promise).mockResolvedValue(null)
  const job = vi.fn().mockReturnValueOnce(hanging.promise).mockResolvedValue('done')
  const target = {
    flutter_inappwebview: {
      callHandler: async (name: string) => {
        if (name === 'cache.get')
          return get()
        if (name === 'cache.set')
          return set()
      },
    },
  }
  vi.stubGlobal('window', target)
  installApp(defineSource({
    ...meta,
    operations: {
      async getContent(ctx, { chapterId }) {
        const store = await useCount(ctx, chapterId === 'other'
          ? 'other'
          : '')
        if (chapterId === 'job')
          return store.$singleFlight('x', job)
        await store.$patch(current => ({ count: current.count + 1 }))
        return String(store.count)
      },
    },
  }))
  const read = (target as typeof target & { content: (key: string) => Promise<string> }).content
  for (const id of ['init', 'write', 'job']) {
    const pending = read(id)
    await vi.advanceTimersByTimeAsync(60000)
    expect(await pending).toBe('')
  }
  await vi.advanceTimersByTimeAsync(0)
  expect(get).toHaveBeenCalledTimes(2)
  expect(set).toHaveBeenCalledOnce()
  expect(job).toHaveBeenCalledOnce()
  const waiting = read('write')
  await vi.advanceTimersByTimeAsync(60000)
  expect(await waiting).toBe('')
  expect(set).toHaveBeenCalledOnce()
  expect(await read('job')).toBe('done')
  expect(await read('other')).toBe('1')
  hanging.resolve(null)
  await vi.runAllTimersAsync()
  expect(set).toHaveBeenCalledTimes(2)
  expect(await read('write')).toBe('1')
})

it('共享恢复的发起者超时，其他回调在自己的预算内合并重新读取', async () => {
  vi.useFakeTimers()
  const useCount = defineStore('restore', {
    state: () => ({ count: 0 }),
    persist: {
      pick: ['count'],
    },
  })
  const first = Promise.withResolvers<string>()
  const get = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue('{"version":1,"data":{"count":5}}')
  const target = {
    flutter_inappwebview: {
      callHandler: async (name: string) => name === 'cache.get'
        ? get()
        : null,
    },
  }
  vi.stubGlobal('window', target)
  installApp(defineSource({
    ...meta,
    operations: {
      async getContent(ctx) {
        return String((await useCount(ctx)).count)
      },
    },
  }))
  const read = (target as typeof target & { content: (key: string) => Promise<string> }).content
  const owner = read('before')
  await vi.advanceTimersByTimeAsync(30000)
  const others = [
    read('a'),
    read('b'),
  ]
  await vi.advanceTimersByTimeAsync(30000)
  expect(await owner).toBe('')
  expect(await Promise.all(others)).toEqual(['5', '5'])
  expect(get).toHaveBeenCalledTimes(2)
  first.resolve('')
  await vi.runAllTimersAsync()
  expect(await read('after')).toBe('5')
})
