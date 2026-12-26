// @vitest-environment node

import { createHash } from 'node:crypto'
import { SourceError } from '@oevery/qysg-source-kit'
import { createRuntime, Http, replaySource } from '@oevery/qysg-source-kit/testing'
import { Window } from 'happy-dom'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import source from '../../src/fqsk'
import liveExpected from '../fixtures/fqsk/content-live.expected.json'
import seeds from '../seeds/fqsk'
import { assertRecordedResult, recordedCases } from './recorded'
import { fixture as loadFixture } from './scenarios'

const { id } = source
const callHandler = vi.fn()
const dom = new Window()
const runtime = createRuntime(source, {
  transport: new Http(),
  document: dom.document as unknown as Document,
})

function response(data: string, statusCode = 200) {
  return {
    data,
    statusCode,
    headers: {},
    method: 'get',
    body: '',
    statusMessage: '',
  }
}

beforeEach(() => {
  callHandler.mockReset()
  vi.stubGlobal('window', {
    flutter_inappwebview: { callHandler },
  })
})

afterEach(() => vi.unstubAllGlobals())
afterAll(() => dom.happyDOM.close())

describe('fqsk 内部模型与真实桥接', () => {
  it.each(recordedCases(source.id))('$name：正式实录经统一执行器核对独立预期', async (input) => {
    const { scenario } = input
    const result = await replaySource(source, scenario)
    expect(result.diagnostic).toBeUndefined()
    expect(result.status).toBe('success')
    assertRecordedResult(input, result.data)
  })

  it('搜索样本的独立关键字段与特殊关键词请求', async () => {
    callHandler.mockResolvedValue(response(loadFixture(id, 'search')))
    const books = await runtime.execute('search', { keyword: '中 &+=/#', page: 1, env: '未知环境' })
    expect(books[0]).toMatchObject({
      name: '我的支书生涯',
      author: 'ageliu',
      bookUrl: 'https://aabook.xyz/book-15.html',
      tocUrl: 'https://aabook.xyz/chapterList-15.html',
    })
    expect(callHandler.mock.calls[0][2]).toBe('https://aabook.xyz/search.html?searchword=%E4%B8%AD%20%26%2B%3D%2F%23&page=1')
  })

  it('详情样本保持书名、作者和目录地址', async () => {
    callHandler.mockResolvedValue(response(loadFixture(id, 'info')))
    expect(await runtime.execute('getBook', { bookUrl: seeds.getBook.bookUrl })).toMatchObject({
      name: '时间可以停止',
      author: '兰陵小生',
      bookUrl: 'https://aabook.xyz/book-6580.html',
      tocUrl: 'https://aabook.xyz/chapterList-6580.html',
      intro: {
        html: expect.stringMatching(/2026-03-24 19:28.*连载中.*0 次点击/s),
      },
    })
  })

  it.each([
    ['author', ''],
    ['recommendations', '../7'],
    ['author', '[{"id":"7"}]'],
  ])('%s 拒绝无效的缓存书号 %s', async (name, input) => {
    await expect(runtime.action(name, input)).rejects.toMatchObject({
      context: { field: 'related.id' },
    })
    expect(callHandler).not.toHaveBeenCalled()
  })

  it('越界回到第一页时原生搜索和旧分类列表都停止翻页', async () => {
    callHandler.mockResolvedValueOnce(response(loadFixture(id, 'search')))
      .mockResolvedValueOnce(response(loadFixture(id, 'find')))
    expect(await runtime.execute('search', { keyword: '我的', page: 13 })).toEqual([])
    expect(await runtime.execute('browse', { url: seeds.browse.url, page: 244 })).toEqual([])
    expect(callHandler.mock.calls[0][2]).toContain('page=13')
    expect(callHandler.mock.calls[1][2]).toContain('pageNum=244')
  })

  it('单页搜索无页码时仅第一页返回结果，无关联书籍时隐藏入口', async () => {
    const single = '<div class="sousuojieguo"><ul><li><a class="biaoti" href="book-8.html">山</a></li></ul></div>'
    callHandler.mockResolvedValue(response(single))
    expect(await runtime.execute('search', { keyword: '山', page: 1 })).toHaveLength(1)
    expect(await runtime.execute('search', { keyword: '山', page: 2 })).toEqual([])
    callHandler.mockResolvedValue(response('<div class="book_name">山</div><ul class="tlzp_list"></ul>'))
    const book = await runtime.execute('getBook', { bookUrl: 'https://aabook.xyz/book-8.html' })
    expect(JSON.stringify(book.intro)).not.toContain('qysgAction')
  })

  it('目录样本保持第一章及连续索引', async () => {
    callHandler.mockResolvedValue(response(loadFixture(id, 'chapter')))
    const chapters = await runtime.execute('getChapters', { tocUrl: seeds.getChapters.tocUrl, bookUrl: seeds.getBook.bookUrl })
    expect(chapters[0]).toEqual({
      name: '第1章 得到时空锁',
      chapterId: 'https://aabook.xyz/read-462749.html',
      index: 0,
      isPay: false,
      isVip: false,
      isVolume: false,
      tag: '4,436 字 · 2026-03-24 19:27',
    })
    expect(chapters.map(chapter => chapter.index)).toEqual(Array.from({ length: chapters.length }, (_, index) => index))
  })

  it('真实正文入口加合成后续响应，只验证请求提取和正文契约', async () => {
    callHandler.mockResolvedValueOnce(response(loadFixture(id, 'content')))
      .mockResolvedValueOnce(response('<p>合成正文</p>'))
    expect(await runtime.execute('getContent', { chapterId: seeds.getContent.chapterId })).toBe('合成正文')
    expect(callHandler.mock.calls).toHaveLength(2)
    expect(callHandler.mock.calls[1][2]).toMatch(/^https:\/\/aabook\.xyz\/_getcontent\.php\?id=462749&v=.+$/)
    expect(JSON.parse(callHandler.mock.calls[1][4]).referer).toBe('https://aabook.xyz/read-462749.html')
  })

  it('真实采集正文符合浏览器独立摘要，隐藏干扰不进入结果', async () => {
    callHandler.mockResolvedValueOnce(response(loadFixture(id, 'content-live-entry')))
      .mockResolvedValueOnce(response(loadFixture(id, 'content-live-response')))
    const text = await runtime.execute('getContent', { chapterId: seeds.getContent.chapterId })
    const semantic = text.replace(/\s+/g, '')
    expect(semantic.length).toBe(liveExpected.semanticLength)
    expect(createHash('sha256').update(semantic).digest('hex')).toBe(liveExpected.semanticSha256)
    expect(text.split('\r\n\r\n')).toHaveLength(liveExpected.paragraphCount)
  })

  it('动态片段中隐藏的标题不触发验证提示', async () => {
    callHandler.mockResolvedValueOnce(response(loadFixture(id, 'content')))
      .mockResolvedValueOnce(response('<h1 aria-hidden="true">请完成验证</h1><p>aabook_readfile 正文</p>'))
    expect(await runtime.execute('getContent', { chapterId: seeds.getContent.chapterId })).toBe('正文')
  })

  it.each([
    ['空响应', ''],
    ['加载占位', '<div id="chapter_content">内容读取中</div>'],
    ['带图片的加载占位', '<center><img src="./images/loading.gif"> 内容读取中...请稍候</center>'],
    ['验证页', '<html><body><h1>请完成验证</h1><p>访问受限</p></body></html>'],
    ['受限页', '<p>访问受限</p>'],
    ['标题含隐藏干扰字', '<h1>请完成<span aria-hidden="true">噪声</span>验证</h1><p>其他文字</p>'],
  ])('动态正文的合成%s保留内部失败', async (_, body) => {
    callHandler.mockResolvedValueOnce(response(loadFixture(id, 'content')))
      .mockResolvedValueOnce(response(body))
    await expect(runtime.execute('getContent', { chapterId: seeds.getContent.chapterId })).rejects.toMatchObject({
      code: 'parse',
      context: { sourceId: 'fqsk', operation: 'getContent', field: 'content.text' },
    })
  })

  it('静态正文拒绝验证页，但正文中的验证提示叙述仍可阅读', async () => {
    callHandler.mockResolvedValueOnce(response('<h1>请完成验证</h1><div id="chapter_content">访问受限</div>'))
    await expect(runtime.execute('getContent', { chapterId: seeds.getContent.chapterId })).rejects.toMatchObject({ code: 'parse' })
    callHandler.mockResolvedValueOnce(response('<div id="chapter_content"><p>屏幕先显示“内容读取中”，随后提示请完成验证，他仍继续阅读。</p></div>'))
    expect(await runtime.execute('getContent', { chapterId: seeds.getContent.chapterId })).toBe('屏幕先显示“内容读取中”，随后提示请完成验证，他仍继续阅读。')
  })

  it('旧分类入口仍可读取，新菜单提供找书和作品榜', async () => {
    callHandler.mockResolvedValue(response(loadFixture(id, 'find')))
    const books = await runtime.execute('browse', { url: seeds.browse.url, page: 1 })
    expect(books[0].bookUrl).toBe('https://aabook.xyz/book-1.html')
    expect((await runtime.execute('getDiscoveryEntries')).slice(0, 2)).toMatchObject([
      {
        title: '找书',
        kind: 'button',
        width: 1,
        action: expect.stringContaining('browse'),
      },
      {
        title: '作品榜',
        kind: 'button',
        width: 1,
        action: expect.stringContaining('books'),
      },
    ])
    expect(callHandler.mock.calls[0][2]).toContain('pageNum=1')
  })

  it.each([
    ['null', null, 'response'],
    [
      '503',
      response('unavailable', 503),
      'http',
    ],
    [
      '响应字段无效',
      { statusCode: 200, data: null },
      'response',
    ],
    [
      '验证页',
      response('<h1>请完成验证</h1>'),
      'parse',
    ],
  ])('%s 是带操作和请求关联的失败', async (_, result, code) => {
    callHandler.mockResolvedValue(result)
    await expect(runtime.execute('getBook', { bookUrl: seeds.getBook.bookUrl })).rejects.toMatchObject({
      code,
      context: {
        sourceId: 'fqsk',
        operation: 'getBook',
        requestId: expect.any(Number),
      },
    })
  })

  it('原生拒绝保留根因，公开诊断不复制敏感消息', async () => {
    const cause = new Error('private native error')
    callHandler.mockRejectedValue(cause)
    const error = await runtime.execute('getBook', { bookUrl: seeds.getBook.bookUrl }).catch(error => error)
    expect(error).toBeInstanceOf(SourceError)
    expect(error.cause).toMatchObject({ name: 'BridgeError', handler: 'http', cause })
    expect(error.diagnostic()).toMatchObject({ code: 'transport', sourceId: 'fqsk', operation: 'getBook' })
    expect(JSON.stringify(error.diagnostic())).not.toContain(cause.message)
  })

  it('正常空搜索成功，缺失条目字段和未完成正文不伪装成功', async () => {
    callHandler.mockResolvedValueOnce(response('<div class="sousuojieguo"><ul></ul></div>'))
    expect(await runtime.execute('search', { keyword: '空', page: 1 })).toEqual([])
    callHandler.mockResolvedValueOnce(response('<div class="sousuojieguo"><ul><li><a class="biaoti" href="book-1.html"></a></li></ul></div>'))
    await expect(runtime.execute('search', { keyword: '空', page: 1 })).rejects.toMatchObject({ code: 'parse' })
    callHandler.mockResolvedValueOnce(response('<div id="chapter_content">内容读取中</div>'))
    await expect(runtime.execute('getContent', { chapterId: 'https://aabook.xyz/read-1.html' })).rejects.toMatchObject({
      code: 'parse',
      context: { field: 'content.text' },
    })
  })

  it('并发操作反序完成时不串用错误上下文', async () => {
    let finishSearch!: (value: unknown) => void
    let finishInfo!: (value: unknown) => void
    callHandler.mockImplementationOnce(() => new Promise(resolve => finishSearch = resolve))
      .mockImplementationOnce(() => new Promise(resolve => finishInfo = resolve))
    const search = runtime.execute('search', { keyword: '空', page: 1 }).catch(error => error)
    const info = runtime.execute('getBook', { bookUrl: seeds.getBook.bookUrl }).catch(error => error)
    await vi.waitFor(() => expect(callHandler).toHaveBeenCalledTimes(2))
    finishInfo(null)
    finishSearch(response('down', 503))
    const [searchError, infoError] = await Promise.all([search, info])
    expect(searchError.context.operation).toBe('search')
    expect(infoError.context.operation).toBe('getBook')
    expect(searchError.context.requestId).not.toBe(infoError.context.requestId)
  })
})
