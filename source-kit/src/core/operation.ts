import type { CacheService, RuntimeProfile, RuntimeServices, SourceContext } from '../types/runtime.ts'

// 每个回调有独立的 cache，跨回调只共享 cache.memory。
export const cacheOperations = new WeakMap<CacheService, {
  wait?: RuntimeServices['wait']
  store?: RuntimeProfile['store']
  commit?: NonNullable<RuntimeServices['cache']>['commit']
}>()

type CacheStorage = Pick<CacheService, 'get' | 'set' | 'remove'>

export function writeCacheValue(cache: CacheStorage, key: string, value: string | null) {
  return value === null
    ? cache.remove(key)
    : cache.set(key, value)
}

// 原生未命中可能返回空串或 null。只恢复仍属于本次写入的值。
export async function restoreCache(cache: CacheStorage, key: string, value: string | null, before: string | null) {
  const current = await cache.get(key) ?? ''
  if (current === (value ?? '') && current !== (before ?? ''))
    await writeCacheValue(cache, key, before)
}

export async function commitCache(cache: CacheService, key: string, value: string | null, before: string | null) {
  const commit = cacheOperations.get(cache)?.commit
  if (commit)
    return commit(key, value, before)
  try {
    await writeCacheValue(cache, key, value)
  }
  catch (error) {
    await restoreCache(cache, key, value, before)
    throw error
  }
}

// 统计只在启用 profile 时关联到操作的校验函数及 DOM 根。
export const profiles = new WeakMap<Node | SourceContext['require'], RuntimeProfile>()

// 主源的 DOM 可能缺少 getRootNode，采集统计不能中断正文和节点复制。
export function nodeProfile(node: Node) {
  return profiles.get(node.getRootNode?.() ?? node)
}

export function now() {
  return globalThis.performance?.now() ?? Date.now()
}
