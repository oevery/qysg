import { Buffer } from 'node:buffer'
import { afterEach, expect, it, vi } from 'vitest'
import { decodeBase64Utf8, decodeUtf8, encodeText, encodeUtf8, EncodingError } from '../../src/index'

afterEach(() => vi.unstubAllGlobals())

it.each(['standard', 'app'])('%s 环境保留 UTF-8 字节和严格校验语义', (environment) => {
  if (environment === 'app') {
    vi.stubGlobal('TextEncoder', undefined)
    vi.stubGlobal('TextDecoder', undefined)
  }
  const text = '中文🌍\0%+&/.'.repeat(10000)
  const expected = Buffer.from(text, 'utf8')
  expect(Buffer.from(encodeUtf8(text)).equals(expected)).toBe(true)
  expect(decodeBase64Utf8(expected.toString('base64'))).toBe(text)
  expect(decodeUtf8(encodeText('\uFEFF\uFEFF中文', 'utf8'))).toBe('\uFEFF中文')
  expect(decodeUtf8(encodeUtf8(''))).toBe('')
  expect(() => encodeUtf8('\uD800')).toThrow(EncodingError)
  for (const bytes of [
    [0xC0, 0x80],
    [0xE4, 0xB8],
    [0xED, 0xA0, 0x80],
    [0xF4, 0x90, 0x80, 0x80],
  ])
    expect(() => decodeUtf8(new Uint8Array(bytes))).toThrow(EncodingError)
})
