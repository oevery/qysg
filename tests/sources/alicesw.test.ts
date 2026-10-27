// @vitest-environment node

import { describe, expect, it } from 'vitest'
import { runSource } from '#src/node/run'
import source from '#src/sources/alicesw'
import { assertRecordedResult, recordedCases } from './recorded'
import { legacyScenario } from './scenarios'

// 从冻结 HTML 的标题、作者和 href 独立核对，不从解析结果生成。
const expectedFirst = {
  search: { name: '我的无限翅膀（我的无限水晶宫）', author: '永恒之皇者', bookUrl: 'https://www.alicesw.com/novel/40558.html' },
  find: { name: '母上攻略：我的娘亲是淫荡神女（九天神女录）', author: '墨加一', bookUrl: 'https://www.alicesw.com/novel/33043.html' },
  chapter: { name: '第1章 求仙', chapterId: 'https://www.alicesw.com/book/51226/7c7c49563a3ec.html', index: 0 },
}

describe('alicesw 真实操作的请求感知回放', () => {
  it.each(recordedCases(source.id))('$name：正式实录与独立预期', async (input) => {
    const { scenario } = input
    const result = await runSource(source, scenario.operation, scenario.args, { scenario })
    expect(result.diagnostic).toBeUndefined()
    expect(result.status).toBe('success')
    assertRecordedResult(input, result.data)
  })

  for (const operation of ['search', 'info', 'chapter', 'content', 'find'] as const) {
    it(`${operation}：历史页面与独立请求预期`, async () => {
      const scenario = legacyScenario(source.id, operation)
      const result = await runSource(source, operation, scenario.args, { scenario })
      expect(result.diagnostic).toBeUndefined()
      expect(result.status).toBe('success')
      if (operation === 'info') {
        expect(result.data).toMatchObject({ name: '明月传', bookUrl: scenario.args[0] })
      }
      else if (operation === 'content') {
        expect(typeof result.data).toBe('string')
        expect((result.data as string).length).toBeGreaterThan(0)
        expect(result.data).toContain('仙者，入山长生。')
        expect(result.data).not.toContain('作者感言')
        expect(result.data).not.toContain('读者交流群')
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
