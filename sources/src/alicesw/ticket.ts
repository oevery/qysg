import type { SourceContext } from '@oevery/qysg-source-kit'
import { decodeBase64, decodeUtf8, defineStore, encodeUtf8 } from '@oevery/qysg-source-kit'

const readerClient = 'web-reader-1'
const ticketMargin = 90 * 1000
const defaultTicketTtl = 1200
function fnv1a(text: string) {
  let hash = 0x811C9DC5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index) & 0xFF
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

function readerProof(timestamp: number, nonce: string) {
  const first = fnv1a(`nb-rtk-v1:${readerClient}:${timestamp}:${nonce}`)
  const second = fnv1a(`nb-rtk-v1#:${nonce}:${timestamp}:${readerClient}:${first.toString(16)}`)
  return first.toString(16).padStart(8, '0') + second.toString(16).padStart(8, '0')
}

function readerNonce() {
  const bytes = new Uint8Array(8)
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  }
  else {
    for (let index = 0; index < bytes.length; index += 1)
      bytes[index] = Math.floor(Math.random() * 256)
  }
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

interface CachedTicket { token: string, expiresAt: number }

async function issueTicket(ctx: SourceContext, origin: string): Promise<CachedTicket> {
  const timestamp = Math.floor(Date.now() / 1000)
  const nonce = readerNonce()
  const issuedAt = Date.now()
  const response = await ctx.http(`${origin}/api/v1/reader/ticket`, {
    method: 'POST',
    followRedirects: false,
    headers: { 'X-Reader-Client': readerClient },
    json: {
      ts: timestamp,
      nonce,
      sig: readerProof(timestamp, nonce),
    },
    dynamicBody: true,
  })
  const result = ctx.parseJson(response, 'reader.ticket') as { code?: unknown, data?: { token?: unknown, expires_in?: unknown }, token?: unknown, expires_in?: unknown }
  const rawToken = result?.data?.token ?? result?.token
  const token = typeof rawToken === 'string'
    ? rawToken
    : ''
  const expires = result?.data?.expires_in ?? result?.expires_in
  ctx.require(token.length > 0 && (result?.code === undefined || result.code === 0 || result.code === 200), 'reader.ticket')
  const ttl = typeof expires === 'number' && Number.isFinite(expires) && expires > 0
    ? expires
    : defaultTicketTtl
  return { token, expiresAt: issuedAt + ttl * 1000 }
}

// 票据按实际原点复用，只保存在当前实例。打开登录页时同时失效所有线路。
const useTickets = defineStore('reader', {
  state: () => ({ routes: {} as Record<string, CachedTicket> }),
})

export async function clearTickets(ctx: SourceContext) {
  const store = await useTickets(ctx)
  await store.$reset()
}

export async function readerTicket(ctx: SourceContext, origin: string) {
  const store = await useTickets(ctx)
  let ticket = store.routes[origin]
  if (!ticket || ticket.expiresAt - ticketMargin <= Date.now()) {
    ticket = await store.$singleFlight(origin, async (current) => {
      const issued = await issueTicket(ctx, origin)
      await current.$patch(({ routes }) => ({
        routes: { ...routes, [origin]: issued },
      }))
      return issued
    }, { retryOnOwnerCancel: true })
  }

  const { token } = ticket
  return {
    token,
    reject() {
      return store.$patch(({ routes }) => {
        // 其他章节可能已换票，迟到的拒绝只能撤销本次实际使用的票据。
        if (routes[origin]?.token !== token)
          return {}
        const next = { ...routes }
        delete next[origin]
        return { routes: next }
      })
    },
  }
}

function rc4(bytes: Uint8Array, secret: string) {
  const key = encodeUtf8(secret)
  const box = new Uint8Array(256)
  for (let index = 0; index < 256; index += 1)
    box[index] = index
  let j = 0
  for (let index = 0; index < 256; index += 1) {
    j = (j + box[index] + (key.length
      ? key[index % key.length]
      : 0)) & 255
    const swap = box[index]
    box[index] = box[j]
    box[j] = swap
  }
  let i = 0
  j = 0
  for (let drop = 0; drop < 256; drop += 1) {
    i = (i + 1) & 255
    j = (j + box[i]) & 255
    const swap = box[i]
    box[i] = box[j]
    box[j] = swap
  }
  const out = new Uint8Array(bytes.length)
  for (let index = 0; index < bytes.length; index += 1) {
    i = (i + 1) & 255
    j = (j + box[i]) & 255
    const swap = box[i]
    box[i] = box[j]
    box[j] = swap
    out[index] = bytes[index] ^ box[(box[i] + box[j]) & 255]
  }
  return out
}

export function decodeChapterContent(encoded: string, nonce: string, token: string) {
  return decodeUtf8(rc4(decodeBase64(encoded), `nb-rs-v1:${nonce}:${token}`))
}
