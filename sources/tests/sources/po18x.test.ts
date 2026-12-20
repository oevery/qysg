// @vitest-environment node

import { runSource } from '@oevery/qysg-source-kit/testing'
import { describe, expect, it } from 'vitest'
import source from '../../src/po18x'
import { assertRecordedResult, recordedCases } from './recorded'
import { exchange, legacyScenario } from './scenarios'

// 从冻结 HTML 的标题、作者和 href 独立核对，不从解析结果生成。
const expectedFirst = {
  search: { name: '我的异世界是游戏模式', author: '迷路的太阳帆', bookUrl: 'https://wap.po18x.vip/book/176517/' },
  find: { name: '我用拼夕夕养活80年代', author: '咬文嚼纸', bookUrl: 'https://wap.po18x.vip/book/176705/' },
  chapter: { name: 'Loser', chapterId: 'https://wap.po18x.vip/123/123027/24648456.html', index: 0 },
}

describe('po18x 真实操作的请求感知回放', () => {
  it.each(recordedCases(source.id))('$name：正式实录与独立预期', async (input) => {
    const { scenario } = input
    const result = await runSource(source, scenario.operation, scenario.args, { scenario })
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
      const result = await runSource(source, operation, scenario.args, { scenario })
      expect(result.diagnostic).toBeUndefined()
      expect(result.status).toBe('success')
      if (operation === 'info') {
        expect(result.data).toMatchObject({ name: '赌 （校园，1V1）', bookUrl: scenario.args[0] })
      }
      else if (operation === 'content') {
        expect(typeof result.data).toBe('string')
        expect((result.data as string).length).toBeGreaterThan(0)
        expect(result.data).toContain('艳阳高照，蝉鸣不休，篮球场上正进行一场激烈的比赛。')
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
    const result = await runSource(source, 'find', scenario.args, { scenario })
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
