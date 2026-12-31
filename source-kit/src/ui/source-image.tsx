import type { ComponentChildren } from 'preact'
import type { PageContext } from '../app/page.ts'
import type { ImageReference } from '../types/models.ts'
import { useEffect, useRef, useState } from 'preact/hooks'
import { useSource } from './context.tsx'

const maxChars = 8 * 1024 * 1024
const imageTimeoutMs = 15_000
const pools = new WeakMap<PageContext, ReturnType<typeof imagePool>>()
const failures = new WeakMap<PageContext, Set<() => void>>()
type Listener = (src: string) => void

export function retryFailedImages(ctx: PageContext) {
  failures.get(ctx)?.forEach(retry => retry())
}

interface Task {
  image: ImageReference
  listeners: Set<Listener>
}

async function fetchImage(ctx: PageContext, image: ImageReference) {
  // 原生请求可能一直没有回调。只让本次等待的结果进入队列和缓存。
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, imageTimeoutMs, null)
  })
  const response = await Promise.race([
    ctx.http(image.url, { headers: image.headers }),
    timeout,
  ]).finally(() => clearTimeout(timer))
  if (!response?.bodyBase64)
    return ''
  const mime = Object.entries(response.headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1][0]?.split(';')[0]
  const type = mime && /^image\/(?:jpeg|png|gif|webp|avif)$/i.test(mime)
    ? mime
    : 'image/jpeg'
  return `data:${type};base64,${response.bodyBase64}`
}

function imagePool(ctx: PageContext) {
  const cache = new Map<string, string>()
  const pending = new Map<string, Task>()
  const queue = new Set<string>()
  let size = 0
  let active = 0

  function discard(key: string) {
    size -= cache.get(key)?.length ?? 0
    cache.delete(key)
  }

  function pump() {
    for (const key of queue) {
      if (active >= 4)
        break
      queue.delete(key)
      const task = pending.get(key)!
      active++
      void fetchImage(ctx, task.image).catch(() => '').then((src) => {
        active--
        pending.delete(key)
        if (src && src.length <= maxChars) {
          cache.set(key, src)
          size += src.length
          for (const oldest of cache.keys()) {
            if (size <= maxChars && cache.size <= 64)
              break
            discard(oldest)
          }
        }
        for (const update of task.listeners)
          update(src)
        pump()
      })
    }
  }

  function subscribe(key: string, image: ImageReference, update: Listener) {
    const hit = cache.get(key)
    if (hit) {
      cache.delete(key)
      cache.set(key, hit)
      update(hit)
      return
    }
    let task = pending.get(key)
    if (!task) {
      task = {
        image,
        listeners: new Set(),
      }
      pending.set(key, task)
      queue.add(key)
    }
    const listeners = task.listeners
    listeners.add(update)
    pump()
    return () => {
      listeners.delete(update)
      // 已派发的原生请求仍可复用。快速滚动或切换标签时丢弃无人等待的排队项。
      if (!listeners.size && pending.get(key) === task && queue.delete(key))
        pending.delete(key)
    }
  }
  return { subscribe, discard }
}

interface Props {
  image: string | ImageReference
  alt?: string
  fallback?: ComponentChildren
}

/** 普通 URL 由浏览器懒加载，带请求头的图片交给当前页面的 HTTP 传输。 */
export function SourceImage({ image, alt = '', fallback }: Props) {
  const ref = typeof image === 'string'
    ? { url: image }
    : image
  if (!/^https?:\/\//i.test(ref.url))
    return <>{fallback}</>
  const headers = Object.entries(ref.headers ?? {}).sort(([a], [b]) => a.localeCompare(b))
  const id = JSON.stringify([ref.url, headers])
  return <Picture key={id} id={id} image={ref} alt={alt} fallback={fallback} />
}

function Picture({ image, alt, fallback, id }: Omit<Props, 'image'> & { image: ImageReference, id: string }) {
  const ctx = useSource()
  // 父组件按 URL 与请求头设 key，重绘传入的等价对象无需重新观察。
  const ref = useRef(image).current
  const native = Object.keys(ref.headers ?? {}).length > 0
  const [src, setSrc] = useState<string | null>(native ? '' : ref.url)
  const [attempt, setAttempt] = useState(0)
  const anchor = useRef<HTMLSpanElement>(null)
  // 空字符串表示等待进入视口或正在加载，只有明确失败的图片参加手动重试。
  useEffect(() => {
    if (src !== null)
      return
    const retries = failures.get(ctx) ?? new Set<() => void>()
    failures.set(ctx, retries)
    const retry = () => {
      setSrc(native ? '' : ref.url)
      setAttempt(value => value + 1)
    }
    retries.add(retry)
    return () => {
      retries.delete(retry)
    }
  }, [ctx, src, native, ref])
  useEffect(() => {
    if (!native)
      return
    let pool = pools.get(ctx)
    if (!pool) {
      pool = imagePool(ctx)
      pools.set(ctx, pool)
    }
    const update = (value: string) => setSrc(value || null)
    if (typeof IntersectionObserver !== 'function')
      return pool.subscribe(id, ref, update)
    let unsubscribe: (() => void) | undefined
    const observer = new IntersectionObserver((entries) => {
      unsubscribe?.()
      if (entries[entries.length - 1].isIntersecting)
        unsubscribe = pool.subscribe(id, ref, update)
      else
        setSrc('')
    }, { rootMargin: '240px 0px' })
    observer.observe(anchor.current!)
    return () => {
      observer.disconnect()
      unsubscribe?.()
    }
  }, [ctx, id, native, ref, attempt])
  const picture = !src
    ? fallback
    : (
        <img
          alt={alt}
          loading="lazy"
          src={src}
          onError={() => {
            pools.get(ctx)?.discard(id)
            setSrc(null)
          }}
        />
      )
  return native
    ? <span ref={anchor}>{picture}</span>
    : <>{picture}</>
}
