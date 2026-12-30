// @vitest-environment node

import { createRuntime, replaySource, runSource } from '@oevery/qysg-source-kit/testing'
import { assert, describe, expect, it } from 'vitest'
import current from '../../src/po18x'
import source from '../fixtures/po18x/legacy/src/po18x'
import { assertRecordedResult, recordedCases } from './recorded'
import { exchange, legacyScenario } from './scenarios'

// 从冻结 HTML 的标题、作者和 href 独立核对，不从解析结果生成。
const expectedFirst = {
  search: { name: '我的异世界是游戏模式', author: '迷路的太阳帆', bookUrl: 'https://wap.po18x.vip/book/176517/' },
  find: { name: '我用拼夕夕养活80年代', author: '咬文嚼纸', bookUrl: 'https://wap.po18x.vip/book/176705/' },
  chapter: { name: 'Loser', chapterId: 'https://wap.po18x.vip/123/123027/24648456.html', index: 0 },
}

describe('po18x 旧站离线回归', () => {
  it.each(recordedCases(source.id, 'legacy'))('$name：正式实录与独立预期', async (input) => {
    const { scenario } = input
    const result = await replaySource(source, scenario)
    expect(result.diagnostic).toBeUndefined()
    expect(result.status).toBe('success')
    assertRecordedResult(input, result.data)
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
      const result = await replaySource(source, scenario)
      expect(result.diagnostic).toBeUndefined()
      assert(result.status === 'success')
      if (result.operation === 'info') {
        expect(result.data).toMatchObject({ name: '赌 （校园，1V1）', bookUrl: scenario.args[0] })
      }
      else if (result.operation === 'content') {
        expect(typeof result.data).toBe('string')
        expect(result.data.length).toBeGreaterThan(0)
        expect(result.data).toContain('艳阳高照，蝉鸣不休，篮球场上正进行一场激烈的比赛。')
      }
      else {
        const items = result.data
        expect(items.length).toBeGreaterThan(0)
        expect(items[0]).toMatchObject(expectedFirst[result.operation])
        for (const [index, item] of items.entries()) {
          expect(item.name).toBeTruthy()
          if (operation === 'chapter') {
            assert('chapterId' in item)
            expect(item.chapterId).toBeTruthy()
            expect(item.index).toBe(index)
          }
          else {
            assert('bookUrl' in item)
            expect(item.bookUrl).toBeTruthy()
          }
        }
      }
    })
  }

  it('合成排行页保留已有 articlegeneral 解析路径，不冒充真实站点样本', async () => {
    const url = 'https://wap.po18x.vip/top/dayvisit_1/'
    const scenario = {
      version: 1 as const,
      sourceId: source.id,
      operation: 'find' as const,
      args: [url, 1],
      provenance: 'synthetic' as const,
      exchanges: [
        exchange('get', url, '<div class="articlegeneral"><span class="p1">玄幻</span><span class="p2"><a href="/book/1/">示例书</a></span><span class="p3"><a>示例作者</a></span></div>'),
      ],
    }
    const result = await replaySource(source, scenario)
    expect(result.status).toBe('success')
    expect(result.data).toMatchObject([
      {
        name: '示例书',
        author: '示例作者',
        kind: '玄幻',
        bookUrl: 'https://wap.po18x.vip/book/1/',
      },
    ])
  })
})

describe('po18x 新站 PO18文学', () => {
  it('缺少页面渲染器时保留找书动作和原生排行', async () => {
    const runtime = createRuntime(current, {
      transport: {
        request: async () => null,
      },
    })
    const entries = await runtime.execute('getDiscoveryEntries')
    expect(entries[0]).toMatchObject({
      kind: 'button',
      title: '找书',
      action: expect.stringContaining('browse'),
    })
    expect(entries).toContainEqual(expect.objectContaining({
      kind: 'list',
      url: 'https://www.po18dd.com/top/allvisit/{{page}}.html',
    }))
  })

  it.each(recordedCases(current.id))('$name：新站真实响应和独立预期', async (input) => {
    const { scenario } = input
    const result = await replaySource(current, scenario)
    expect(result.status).toBe('success')
    assertRecordedResult(input, result.data)
  })

  it('详情简介展示站点元数据，章数只统计完整目录', async () => {
    const { scenario } = recordedCases(current.id).find(input => input.name === 'info-live')!
    const result = await replaySource(current, scenario)
    assert(result.status === 'success' && result.operation === 'info' && typeof result.data.intro !== 'string', '详情应提供 HTML 简介')
    const { html } = result.data.intro
    expect(html).toContain('2023-11-20 03:51 · 共 105 章')
    expect(html).toContain('作者作品 @onclick:qysgAction')
    expect(html).not.toContain('search.php')
    expect(html).toContain('/sort/18/1.html')
    expect(html).toContain('连载')
    expect(html).toContain('在学校里八杆子打不着')
    expect(html).not.toContain('简介：')
  })

  it('详情与目录都从完整列表读取，跳过前面的更新区和缺少地址的章节', async () => {
    const url = `${current.url}/info/1.html`
    const html = `<div id="info"><h1>示例</h1></div>
      <div id="list"><dl><dt>最近更新</dt><dd><a rel="chapter" href="/html/2.html">第二章</a></dd></dl>
      <dl><dt>全部章节列表</dt>
        <dd><a rel="chapter">缺地址</a></dd>
        <dd><a rel="chapter" href="">空地址</a></dd>
        <dd><a rel="chapter" href="/html/1.html">第一章</a></dd>
      </dl></div>`
    const transport = {
      async request() {
        return exchange('get', url, html).response
      },
    }
    const info = await runSource(current, 'getBook', { bookUrl: url }, { transport })
    const toc = await runSource(current, 'getChapters', { tocUrl: url }, { transport })
    expect(toc.data).toMatchObject([
      { name: '第一章' },
    ])
    expect(info.data).toMatchObject({
      intro: {
        html: expect.stringContaining('共 1 章'),
      },
    })
  })

  it('作者唯一命中时从详情恢复可访问的书籍和目录地址', async () => {
    const info = recordedCases(current.id).find(input => input.name === 'info-live')!
    const result = await runSource(current, 'search', { keyword: '作者：木口银', page: 1 }, {
      transport: {
        async request(method, url, options) {
          expect(method).toBe('post')
          expect(url).toBe('https://www.po18dd.com/modules/article/search.php')
          expect(options?.body).toBe('searchtype=author&searchkey=%E6%9C%A8%E5%8F%A3%E9%93%B6')
          return info.scenario.exchanges[0].response
        },
      },
    })
    expect(result.data).toMatchObject([
      {
        name: '赌 （校园，1V1）',
        bookUrl: info.scenario.args[0],
        tocUrl: info.scenario.args[0],
        author: '木口银',
        intro: expect.stringContaining('在学校里八杆子打不着'),
      },
    ])
  })

  it('搜索翻页拒绝串词和重复首页，保留正确的第二页', async () => {
    for (const [keyword, page] of [
      ['其他', 2],
      ['我的', 1],
      ['我的', 2],
    ] as const) {
      const html = `<div class="c_nav"><b class="hot">${keyword}</b></div>
        <div id="jieqi_page_contents"><div class="c_row"><span class="c_subject"><a href="/info/1.html">我的书</a></span></div></div>
        <div id="pagelink"><strong>${page}/3</strong></div>`
      const result = await runSource(current, 'search', { keyword: '我的', page: 2 }, {
        transport: {
          async request(method, url) {
            expect(method).toBe('get')
            expect(url).toBe('https://www.po18dd.com/modules/article/search.php?searchkey=%E6%88%91%E7%9A%84&searchtype=articlename&page=2')
            return exchange(method, url, html).response
          },
        },
      })
      expect(result.data).toHaveLength(keyword === '我的' && page === 2
        ? 1
        : 0)
    }
  })

  it('排行跳过表头并保留最新章节与作者', async () => {
    const url = 'https://www.po18dd.com/top/allvisit/2.html'
    const html = `<div id="topcontent"><div class="right"><ul>
      <li class="li_header">文章名称</li>
      <li><span class="s1"><a href="/info/1.html">示例</a></span><span class="s2"><a>第二章</a></span><span class="s3">作者</span></li>
      </ul></div></div><div id="pagelink"><strong>2/3</strong></div>`
    const result = await runSource(current, 'browse', { url: 'https://www.po18dd.com/top/allvisit/{{page}}.html', page: 2 }, {
      transport: {
        async request(method, address) {
          expect(address).toBe(url)
          return exchange(method, url, html).response
        },
      },
    })
    expect(result.data).toMatchObject([
      {
        name: '示例',
        author: '作者',
        latestChapterTitle: '第二章',
        bookUrl: 'https://www.po18dd.com/info/1.html',
      },
    ])
  })
})
