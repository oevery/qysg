// @vitest-environment node

import { Buffer } from 'node:buffer'
import { replaySource, runSource } from '@oevery/qysg-source-kit/testing'
import { assert, describe, expect, it } from 'vitest'
import source from '../../src/yaoluku'
import { assertRecordedResult, recordedCases } from './recorded'
import { exchange, fixture } from './scenarios'

const bookUrl = 'https://www.yaoluku.com/book/3571/'
const challenge = '<script> window.location.href ="/book/3571/"; </script>'

describe('yaoluku 真实操作的请求感知回放', () => {
  it.each(recordedCases(source.id))('$name：正式实录与独立预期', async (input) => {
    const { scenario } = input
    const result = await replaySource(source, scenario)
    expect(result.diagnostic).toBeUndefined()
    expect(result.status).toBe('success')
    assertRecordedResult(input, result.data)
  })

  it('正文解码已确认的 Base64 UTF-8 数据，不执行站点脚本', async () => {
    const url = 'https://www.yaoluku.com/book/3571/599078.html'
    const html = '<div id="article"></div><script>var encoded = "PHA+5Lit5paHPC9wPjxwPkhlbGxvIHdvcmxkPC9wPg=="; document.getElementById("article").innerHTML = decodeBase64Utf8(encoded); throw new Error("must not execute");</script>'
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
    const result = await replaySource(source, scenario)
    expect(result.status).toBe('success')
    expect(result.data).toBe('中文\r\n\r\nHello world')
  })

  function readEncoded(encoded: string) {
    const url = 'https://www.yaoluku.com/book/3571/599078.html'
    const html = `<div id="article"></div><script>var encoded = "${encoded}"; document.getElementById("article").innerHTML = decodeBase64Utf8(encoded);</script>`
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
    return replaySource(source, scenario)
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

  it('首次同路径重载后可读取详情、完整目录和正文', async () => {
    const requests: string[] = []
    const transport = {
      async request(method: string, url: string) {
        requests.push(url)
        if (requests.length === 1)
          return exchange(method, url, challenge, {}, 403).response
        return exchange(method, url, fixture(source.id, 'info-live-response-1')).response
      },
    }
    const info = await runSource(source, 'getBook', { bookUrl }, { transport })
    assert(info.status === 'success' && typeof info.data.intro !== 'string')
    expect(info.data).toMatchObject({
      bookUrl,
      tocUrl: bookUrl,
      author: '辰沙Asa',
      kind: '穿越历史',
      wordCount: '70 万字',
    })
    const { html } = info.data.intro
    expect(html).toContain('共 563 章')
    expect(html).toContain('辰沙Asa @onclick:qysgAction')
    expect(html).toContain('穿越历史 @onclick:qysgAction')
    expect(html).not.toContain('永久地址')
    const toc = await runSource(source, 'getChapters', { tocUrl: bookUrl }, { transport })
    expect(requests).toEqual([bookUrl, bookUrl, bookUrl])
    assert(toc.status === 'success')
    expect(toc.data).toHaveLength(563)
    expect(toc.data.slice(0, 2)).toMatchObject([
      { name: '分节阅读 1', chapterId: `${bookUrl}599078.html` },
      { name: '分节阅读 2', chapterId: `${bookUrl}599081.html` },
    ])
    const chapterId = toc.data[1].chapterId
    const content = await replaySource(source, {
      version: 1,
      sourceId: source.id,
      operation: 'content',
      args: [chapterId],
      provenance: 'synthetic',
      exchanges: [
        exchange('get', `${bookUrl}599081.html`, '<article id="article"><p>继续阅读</p></article>'),
      ],
    })
    expect(content.data).toBe('继续阅读')
  })

  it.each([
    [challenge, 2],
    ['<script>window.location.href="/";</script>', 1],
    ['Forbidden', 1],
  ] as const)('403 只重试同路径初始化一次：%s', async (html, count) => {
    let calls = 0
    const result = await runSource(source, 'getBook', { bookUrl }, {
      transport: {
        async request(method, url) {
          calls++
          return exchange(method, url, html, {}, 403).response
        },
      },
    })
    expect(calls).toBe(count)
    expect(result.diagnostic).toMatchObject({ code: 'http', statusCode: 403 })
  })

  it('搜索保留高亮书名、作者、字数和真实封面', async () => {
    const input = recordedCases(source.id).find(item => item.name === 'search-live')!
    const result = await replaySource(source, input.scenario)
    expect(result.data).toMatchObject([
      {
        name: '我有墙头千千万',
        author: '辰沙Asa',
        bookUrl,
        coverUrl: expect.stringContaining('/3571s.jpg'),
        wordCount: '70 万字',
      },
    ])
  })

  it('完本分类翻页越界返回首页时结束', async () => {
    const result = await replaySource(source, {
      version: 1,
      sourceId: source.id,
      operation: 'find',
      args: ['https://www.yaoluku.com/quanben/sort/5/{{page}}/', 2],
      provenance: 'synthetic',
      exchanges: [
        exchange('get', `${source.url}/quanben/sort/5/2/`, fixture(source.id, 'find-live-response-1')),
      ],
    })
    expect(result.data).toEqual([])
  })
})
