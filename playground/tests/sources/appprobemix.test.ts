// @vitest-environment node

import { runSource } from '@oevery/qysg-source-kit/testing'
import { expect, it } from 'vitest'
import source from '../../src/appprobemix/index.ts'

it('发现与搜索给出同一组混合样书，独立章节标识可以恢复正文', async () => {
  const url = 'https://appprobemix.invalid/v1/list'
  const list = await runSource(source, 'browse', { url, page: 1 })
  const search = await runSource(source, 'search', { keyword: '混合', page: 1 })
  expect(search.data).toEqual(list.data)
  expect(list.data?.map(book => book.type)).toEqual(['0', '0', '2', '2'])
  expect((await runSource(source, 'browse', { url, page: 2 })).data).toEqual([])
  const texts: string[] = []
  for (const book of list.data!) {
    const detail = await runSource(source, 'getBook', { bookUrl: book.bookUrl })
    expect(detail.data).toEqual(book)
    const toc = await runSource(source, 'getChapters', { tocUrl: book.tocUrl })
    for (const { chapterId } of toc.data!) {
      const chapter = await runSource(source, 'getContent', { chapterId })
      expect(chapter.requests).toHaveLength(0)
      texts.push(chapter.data!)
    }
  }
  expect(texts).toHaveLength(6)
  expect(texts[0]).toMatch(/^A1/)
  expect(texts[1]).toMatch(/^A2/)
  expect(texts[2]).toMatch(/图前.*\r\n<img .*\r\nB1 · 图后/)
  expect(texts[3]).toMatch(/^(?:<img src="data:image\/png;base64,[\w+/=]+" \/>){3}$/)
  for (const [index, order] of [
    [1, 2, 3],
    [3, 2, 1],
  ].entries()) {
    const expected = order.map(page =>
      `<img src="http://127.0.0.1:5173/mix/D/${index + 1}/${page}.png,{"headers":{"Referer":"https://appprobemix.invalid/"}}" />`)
    expect(texts[index + 4]).toBe(expected.join(''))
  }
})

it('单源搜索按分类过滤混合样书，切回全部可恢复混合结果', async () => {
  const input = { keyword: '混合', page: 1, env: 'searchone' }
  for (const [searchType, expected] of [
    [
      'novel',
      ['0', '0'],
    ],
    [
      'comic',
      ['2', '2'],
    ],
    ['audio', []],
    [
      'all',
      ['0', '0', '2', '2'],
    ],
  ] as const) {
    const result = await runSource(source, 'search', input, { searchType })
    expect(result.data?.map(book => book.type)).toEqual(expected)
  }
})
