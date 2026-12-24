// @vitest-environment node

import { Buffer } from 'node:buffer'
import { runSource } from '@oevery/qysg-source-kit/testing'
import { describe, expect, it } from 'vitest'
import source from '../../src/69xku'
import { assertRecordedResult, recordedCases } from './recorded'
import { exchange, legacyScenario } from './scenarios'

// 从冻结 HTML 的标题、作者和 href 独立核对，不从解析结果生成。
const expectedFirst = {
  search: { name: '我的超凡系统', author: '披雪斩狼', bookUrl: 'https://www.69xku.com/book/50800/' },
  find: { name: '献身蛮族山民的高洁女武神', author: '生于紫室', bookUrl: 'https://www.69xku.com/book/50803/' },
  chapter: { name: '我有墙头千千万_分节阅读_2', chapterId: 'https://www.69xku.com/book/3571/599078.html', index: 0 },
}

describe('69xku 真实操作的请求感知回放', () => {
  it.each(recordedCases(source.id))('$name：正式实录与独立预期', async (input) => {
    const { scenario } = input
    const result = await runSource(source, scenario.operation, scenario.args, { scenario })
    expect(result.diagnostic).toBeUndefined()
    expect(result.status).toBe('success')
    assertRecordedResult(input, result.data)
  })

  it('正文解码已确认的 Base64 UTF-8 数据，不执行站点脚本', async () => {
    const url = 'https://www.69xku.com/book/3571/599078.html'
    const html = '<div id="rtext"></div><script>var encoded = "PHA+5Lit5paHPC9wPjxwPkhlbGxvIHdvcmxkPC9wPg=="; document.getElementById("rtext").innerHTML = decodeBase64Utf8(encoded); throw new Error("must not execute");</script>'
    const scenario = {
      version: 1 as const,
      sourceId: source.id,
      operation: 'content' as const,
      args: [url],
      provenance: 'synthetic' as const,
      exchanges: [
        exchange('get', url, html),
      ],
    }
    const result = await runSource(source, 'content', scenario.args, { scenario })
    expect(result.status).toBe('success')
    expect(result.data).toBe('中文\r\n\r\nHello world')
  })

  function readEncoded(encoded: string) {
    const url = 'https://www.69xku.com/book/3571/599078.html'
    const html = `<div id="rtext"></div><script>var encoded = "${encoded}"; document.getElementById("rtext").innerHTML = decodeBase64Utf8(encoded);</script>`
    const scenario = {
      version: 1 as const,
      sourceId: source.id,
      operation: 'content' as const,
      args: [url],
      provenance: 'synthetic' as const,
      exchanges: [
        exchange('get', url, html),
      ],
    }
    return runSource(source, 'content', scenario.args, { scenario })
  }

  it('解码片段中的验证标题和附加说明不能作为正文返回', async () => {
    const encoded = Buffer.from('<h1>请完成验证</h1><p>验证通过后继续阅读</p>').toString('base64')
    const result = await readEncoded(encoded)
    expect(result.diagnostic).toMatchObject({ field: 'content.text', reason: 'page-notice' })
  })

  it.each(['', '%%%', '/w=='])('空值或无效正文编码不能变成成功内容：%s', async (encoded) => {
    const result = await readEncoded(encoded)
    expect(result.status).toBe('failed')
    expect(result.data).toBeUndefined()
  })

  for (const operation of [
    'search',
    'info',
    'chapter',
    'content',
    'find',
  ] as const) {
    it(`${operation}：历史页面与独立请求预期`, async () => {
      const scenario = legacyScenario(source.id, operation)
      const result = await runSource(source, operation, scenario.args, { scenario })
      expect(result.diagnostic).toBeUndefined()
      expect(result.status).toBe('success')
      if (operation === 'info') {
        expect(result.data).toMatchObject({ name: '我有墙头千千万', bookUrl: scenario.args[0] })
      }
      else if (operation === 'content') {
        expect(typeof result.data).toBe('string')
        expect((result.data as string).length).toBeGreaterThan(0)
        expect(result.data).toContain('第1章我真的很高冷')
      }
      else {
        const items = result.data as Record<string, unknown>[]
        expect(items.length).toBeGreaterThan(0)
        expect(items[0]).toMatchObject(expectedFirst[operation])
        for (const [index, item] of items.entries()) {
          expect(item.name).toBeTruthy()
          if (operation === 'chapter') {
            expect(item.chapterId).toBeTruthy()
            expect(item.index).toBe(index)
          }
          else {
            expect(item.bookUrl).toBeTruthy()
          }
        }
      }
    })
  }
})
