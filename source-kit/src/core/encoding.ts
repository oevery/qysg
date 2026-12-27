import { EncodingError } from './errors.ts'

/**
 * 纯 TypeScript 编码转换工具
 *
 * UTF-8 在缺少编码构造器时使用 URI 内建函数，GBK 同步编码用 TextDecoder 反建字节表。
 * 当前编码只承诺 UTF-8/GBK；旧标签仍可传入，但明确拒绝未支持路径。
 * 无需依赖 Node.js Buffer 或 Flutter 原生调用。
 */

// ─── 类型 ──────────────────────────────────────────────────

/**
 * Encoding Standard 编码标签
 *
 * @see https://encoding.spec.whatwg.org/#names-and-labels
 */
export type EncodingLabel
  = | 'utf-8' | 'utf8'
    | 'ibm866' | 'iso-8859-2' | 'iso-8859-3' | 'iso-8859-4' | 'iso-8859-5'
    | 'iso-8859-6' | 'iso-8859-7' | 'iso-8859-8' | 'iso-8859-10' | 'iso-8859-13'
    | 'iso-8859-14' | 'iso-8859-15' | 'iso-8859-16' | 'koi8-r' | 'koi8-u'
    | 'macintosh' | 'windows-874' | 'windows-1250' | 'windows-1251'
    | 'windows-1252' | 'windows-1253' | 'windows-1254' | 'windows-1255'
    | 'windows-1256' | 'windows-1257' | 'windows-1258' | 'x-mac-cyrillic'
    | 'gbk' | 'gb18030' | 'big5'
    | 'euc-jp' | 'iso-2022-jp' | 'shift_jis' | 'shift-jis'
    | 'euc-kr'
    | 'utf-16be' | 'utf-16le'

// ─── 编码映射表 ────────────────────────────────────────────

let gbkTable: Map<string, number[]> | undefined

/** 反向建立 GBK 字节表，首次编码非 ASCII 字符时初始化。 */
function getGbkTable() {
  if (gbkTable)
    return gbkTable
  if (typeof TextDecoder !== 'function')
    throw new EncodingError()
  const table = new Map<string, number[]>()
  const decoder = new TextDecoder('gbk', { fatal: true })
  for (let byte = 0x80; byte <= 0xFF; byte++) {
    try {
      table.set(decoder.decode(new Uint8Array([byte])), [byte])
    }
    catch { /* 不完整或非法单字节 */ }
  }

  for (let high = 0x81; high <= 0xFE; high++) {
    for (let low = 0x40; low <= 0xFE; low++) {
      try {
        const char = decoder.decode(new Uint8Array([high, low]))
        if (char && !table.has(char))
          table.set(char, [high, low])
      }
      catch { /* 非法字节序列，跳过 */ }
    }
  }

  gbkTable = table
  return table
}

// ─── 公共 API ──────────────────────────────────────────────

/**
 * 将字符串从一种编码转为另一种编码的字节序列
 *
 * @param str - 原始字符串
 * @param to - 已验证目标为 UTF-8/GBK，其余旧标签明确抛出 EncodingError
 * @param from - JS 字符串只接受 UTF-8 源语义，其余参数明确拒绝
 * @returns 目标编码的字节数组
 *
 * @example
 * ```ts
 * encodeText('我的', 'gbk')   // => Uint8Array [0xCE, 0xD2, 0xB5, 0xC4]
 * encodeText('hello', 'gbk')  // => Uint8Array [0x68, 0x65, 0x6C, 0x6C, 0x6F]
 * ```
 */
export function encodeText(str: string, to: EncodingLabel, from: EncodingLabel = 'utf-8'): Uint8Array {
  // 旧标签签名保留，但只承诺已验证的 UTF-8/GBK，不再静默丢字节。
  const fromNorm = from.toLowerCase().replace(/[-_]/g, '')
  if (fromNorm !== 'utf8')
    throw new EncodingError()

  const toNorm = to.toLowerCase().replace(/[-_]/g, '')
  if (toNorm !== 'utf8' && toNorm !== 'gbk')
    throw new EncodingError()
  if (toNorm === 'utf8')
    return encodeUtf8(str)

  const bytes: number[] = []

  for (const char of str) {
    const code = char.codePointAt(0)!
    if (code <= 0x7F) {
      bytes.push(code)
    }
    else {
      const mapped = getGbkTable().get(char)
      if (mapped)
        bytes.push(...mapped)
      else
        throw new EncodingError()
    }
  }

  return new Uint8Array(bytes)
}

/** 严格编码，避免 TextEncoder 静默替换孤立代理字符。 */
export function encodeUtf8(text: string): Uint8Array {
  if (/[\uD800-\uDFFF]/u.test(text))
    throw new EncodingError()
  if (typeof TextEncoder === 'function')
    return new TextEncoder().encode(text)

  const escaped = encodeURIComponent(text)
  const bytes = new Uint8Array(escaped.length)
  let length = 0
  for (let i = 0; i < escaped.length; i++) {
    if (escaped[i] === '%') {
      bytes[length++] = Number.parseInt(escaped.slice(i + 1, i + 3), 16)
      i += 2
    }
    else {
      bytes[length++] = escaped.charCodeAt(i)
    }
  }
  return bytes.slice(0, length)
}

/** 与 fatal UTF-8 解码一致，去掉一个前导 BOM，非法字节报错。 */
export function decodeUtf8(bytes: Uint8Array): string {
  try {
    if (typeof TextDecoder === 'function')
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return decodeURIComponent(percentEncode(bytes)).replace(/^\uFEFF/, '')
  }
  catch {
    throw new EncodingError()
  }
}

/**
 * 将字节数组转为 URL percent-encoding 字符串
 *
 * ASCII URL 非保留字符保留原样，其余字节转为 `%XX` 格式。
 *
 * @example
 * ```ts
 * percentEncode(encodeText('我的', 'gbk'))  // => '%CE%D2%B5%C4'
 * percentEncode(encodeText('hello', 'gbk'))  // => 'hello'
 * ```
 */
export function percentEncode(bytes: Uint8Array): string {
  let result = ''
  for (const b of bytes) {
    if (
      (b >= 0x30 && b <= 0x39) // 0-9
      || (b >= 0x41 && b <= 0x5A) // A-Z
      || (b >= 0x61 && b <= 0x7A) // a-z
      || b === 0x2D || b === 0x2E || b === 0x5F || b === 0x7E // - . _ ~
    ) {
      result += String.fromCharCode(b)
    }
    else {
      result += `%${b.toString(16).toUpperCase().padStart(2, '0')}`
    }
  }
  return result
}

/**
 * 将 UTF-8 字符串编码为 GBK 并 percent-encode
 *
 * 等价于 `percentEncode(encodeText(str, 'gbk'))`，适用于构造 GBK 编码的 URL 参数。
 *
 * @example
 * ```ts
 * percentEncodeGBK('我的')  // => '%CE%D2%B5%C4'
 * percentEncodeGBK('hello') // => 'hello'
 * ```
 */
export function percentEncodeGBK(str: string): string {
  return percentEncode(encodeText(str, 'gbk'))
}

export function encodeBase64(bytes: Uint8Array) {
  // 页面和响应体可能超过 WebView 单次函数调用的参数上限。
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 8192)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  return btoa(binary)
}

export function isStandardBase64(encoded: string): boolean {
  return !!encoded && /^(?:[a-z0-9+/]{4})*(?:[a-z0-9+/]{2}==|[a-z0-9+/]{3}=)?$/i.test(encoded)
}

/** 校验标准 Base64 的字符、长度与填充，返回原始字节。 */
export function decodeBase64(encoded: string): Uint8Array {
  if (!isStandardBase64(encoded))
    throw new EncodingError()
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const bytes = new Uint8Array(encoded.length / 4 * 3 - (encoded.endsWith('==')
    ? 2
    : encoded.endsWith('=')
      ? 1
      : 0))
  let offset = 0
  for (let i = 0; i < encoded.length; i += 4) {
    let bits = 0
    for (let j = 0; j < 4; j++) {
      bits = (bits << 6) | (encoded[i + j] === '='
        ? 0
        : alphabet.indexOf(encoded[i + j]))
    }
    for (const shift of [16, 8, 0]) {
      if (offset < bytes.length)
        bytes[offset++] = (bits >> shift) & 0xFF
    }
  }
  return bytes
}

/** 从标准 Base64 严格解码 UTF-8。任一格式非法时抛出 EncodingError。 */
export function decodeBase64Utf8(encoded: string): string {
  return decodeUtf8(decodeBase64(encoded))
}
