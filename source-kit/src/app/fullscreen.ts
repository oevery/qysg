import type { AppCache } from './bridge.ts'

export const heartbeatDelay = 55_000

export function heartbeatKey(id: string) {
  return `qysg.fullscreen.${id}`
}

export function isLive(value: string | null, now = Date.now()) {
  const stamp = Number(value)
  return Number.isFinite(stamp) && stamp > 0 && stamp > now - 3000
}

// 原生关闭 WebView 时不保证派发 pagehide，主源只看最近一次心跳。
export function startHeartbeat(root: HTMLElement, id: string, cache: AppCache) {
  const key = heartbeatKey(id)
  const elapsed = Date.now() - Number(root.dataset.openedAt)
  let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(beat, Math.max(0, heartbeatDelay - elapsed))
  async function beat() {
    await cache.set(key, String(Date.now())).catch(() => {})
    if (timer !== undefined)
      timer = setTimeout(beat, 1000)
  }
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) {
      clearTimeout(timer)
      timer = undefined
    }
  })
}
