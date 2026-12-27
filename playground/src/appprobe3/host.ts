/* eslint-disable no-restricted-globals -- 探测包直接测量 WebView 与原生 handler，作为 SDK 调用的独立对照。 */
import { withQuery } from '@oevery/qysg-source-kit'

export const site = 'https://www.alicesw.homes'
export const query = {
  target_type: 'book',
  target_id: '50449',
  page: 1,
  page_size: 20,
}
export const endpoint = withQuery(`${site}/api/v1/comments`, query)

export function summary(status: number, text: string) {
  const head = `${String(status)} · `
  try {
    const result = JSON.parse(text)
    const rows = result?.data?.comments
    if (status < 200 || status >= 300 || !Array.isArray(rows) || ![0, 200, undefined].includes(result.code))
      return `调用失败 · ${head}评论响应异常`
    return `通过 · ${head + rows.length} 条主评`
  }
  catch {
    return `调用失败 · ${head}非 JSON`
  }
}

export function hasBridge() {
  return typeof window !== 'undefined' && typeof window.flutter_inappwebview?.callHandler === 'function'
}

export async function nativeHttp() {
  if (!hasBridge())
    return '不支持 · 桥接缺失'
  // 与当前项目的默认 UA 对齐，直接调 handler 作 SDK 请求的对照。
  const headers = {
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36',
    'origin': site,
    'referer': `${site}/`,
  }
  const result = await window.flutter_inappwebview.callHandler('http', 'get', endpoint, '', JSON.stringify(headers), true, '')
  if (result == null || typeof result !== 'object') {
    return result === null
      ? '调用失败 · 返回 null'
      : `调用失败 · 返回 ${typeof result}`
  }
  const missing = [
    'statusCode',
    'data',
    'body',
    'method',
    'headers',
    'statusMessage',
  ].filter(k => result[k] == null)
  const data = typeof result.data === 'string'
    ? summary(result.statusCode, result.data)
    : `调用失败 · data=${typeof result.data}`
  return missing.length
    ? `${data} · 缺 ${missing.join('/')}`
    : `${data} · 对象`
}

export function xhr() {
  if (typeof XMLHttpRequest !== 'function')
    return Promise.resolve('不支持')
  return new Promise<string>((resolve) => {
    const request = new XMLHttpRequest()
    request.open('GET', endpoint)
    request.timeout = 11500
    request.onload = () => resolve(summary(request.status, request.responseText))
    request.onerror = () => resolve('调用失败 · 网络或跨域错误')
    request.ontimeout = () => resolve('调用失败 · 超时')
    request.send()
  })
}

export async function webFetch() {
  if (typeof fetch !== 'function')
    return '不支持'
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 11500)
  try {
    const response = await fetch(endpoint, { credentials: 'same-origin', signal: controller.signal })
    return summary(response.status, await response.text())
  }
  finally {
    clearTimeout(timer)
  }
}

export function openNativePage() {
  return window.flutter_inappwebview.callHandler('startBrowser', `data:text/html;base64,${btoa('<h2>V3 / Full screen</h2>')}`, 'V3 全屏对照', '{}')
}

export function platform() {
  if (typeof navigator === 'undefined')
    return '未知平台'
  return /Android|iPhone|iPad|Macintosh|Windows|Linux/i.exec(navigator.userAgent)?.[0] ?? '未知平台'
}

export function hostChecks(add: (label: string, run: () => boolean | string) => void) {
  add('fetch 接口', () => typeof fetch === 'function' || '不支持')
  add('XHR 接口', () => typeof XMLHttpRequest === 'function' || '不支持')
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    add(name, () => {
      const storage = typeof window !== 'undefined' && window[name]
      if (!storage)
        return '不支持'
      const marker = `appprobe3.check.${Date.now()}${Math.random()}`
      storage.setItem(marker, 'ok')
      try {
        return storage.getItem(marker) === 'ok'
      }
      finally {
        storage.removeItem(marker)
      }
    })
  }
}
