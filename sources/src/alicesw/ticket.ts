import type { SourceContext } from '@oevery/qysg-source-kit'
import { decodeBase64, decodeUtf8, encodeUtf8, SourceError } from '@oevery/qysg-source-kit'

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

// 票据只在同一个运行实例和线路内复用，失败的申请不会留在缓存中。
interface TicketEntry {
  pending: Promise<CachedTicket>
  until: number
  value?: CachedTicket
}
const tickets = new WeakMap<SourceContext['cache']['memory'], Map<string, TicketEntry>>()

export function clearTickets(ctx: SourceContext) {
  tickets.delete(ctx.cache.memory)
}

export async function readerTicket(ctx: SourceContext, origin: string, rejected?: CachedTicket): Promise<CachedTicket> {
  const { memory } = ctx.cache
  let routes = tickets.get(memory)
  if (!routes) {
    routes = new Map()
    tickets.set(memory, routes)
  }
  const current = routes.get(origin)
  if (current && current.until > Date.now() && (!rejected || current.value !== rejected)) {
    try {
      return await current.pending
    }
    catch (error) {
      // 取票绑定发起者的回调预算，其他等待者仍可用自己的预算合并补取一次。
      if (!(error instanceof SourceError) || (error.code !== 'cancelled' && error.code !== 'timeout'))
        throw error
      // 先检查调用预算和登录代次，避免过期等待者抢先注册失败的补取。
      ctx.require(tickets.get(memory) === routes, 'reader.ticket', 'cancelled')
      const replacement = routes.get(origin)
      if (replacement && replacement !== current)
        return replacement.pending
    }
  }
  const pending = issueTicket(ctx, origin)
  const entry: TicketEntry = { pending, until: Date.now() + 60_000 }
  routes.set(origin, entry)
  try {
    const ticket = await pending
    entry.value = ticket
    entry.until = ticket.expiresAt - ticketMargin
    return ticket
  }
  catch (error) {
    if (routes.get(origin) === entry)
      routes.delete(origin)
    throw error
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
