// @vitest-environment node

import { runSource } from '@oevery/qysg-source-kit/testing'
import { expect, it } from 'vitest'
import { key, revision } from '../../src/appprobe3/checks.ts'
import { summary } from '../../src/appprobe3/host.ts'
import source from '../../src/appprobe3/index.ts'

it('样书在断网时可进入两章并从缓存正文分派独立动作', async () => {
  const search = await runSource(source, 'search', { keyword: '探测', page: 1 })
  expect(search.data?.map(book => book.name)).toEqual(['V3 探测 · 原生入口', 'V3 探测 · 多层跳转'])
  const url = `https://appprobe3.invalid/${revision}/book/1`
  expect(search.data?.[0].bookUrl).toBe(url)
  expect(key('main')).toContain(revision)
  const book = await runSource(source, 'getBook', { bookUrl: url })
  expect(book.data?.tocUrl).toBe(url)
  expect(JSON.stringify(book.data?.intro)).toContain('introRequest')
  const chapters = await runSource(source, 'getChapters', { tocUrl: url })
  expect(chapters.data?.map(item => item.chapterId)).toEqual([`${url}/read/1`, `${url}/read/2`])
  const chapter = await runSource(source, 'getContent', { chapterId: `${url}/read/1` })
  expect(chapter.requests).toHaveLength(0)
  expect(chapter.data).toContain(`探测版本 · ${revision}`)
  expect(chapter.data).toContain('dp:3')
  expect(chapter.data).toContain('data:image/svg+xml;base64,')
  const actions = [
    ...chapter.data!.matchAll(/qysgAction\(`([^`]+)`\)/g),
  ]
  expect(actions.map(match => JSON.parse(decodeURIComponent(match[1])))).toEqual([
    ['probe', 'bubble'],
    ['probe', 'end'],
  ])
})

it('评论统计只显示数量和结构异常', () => {
  expect(summary(200, '{"data":{"comments":[{"content":"测试原文"}]}}')).toBe('通过 · 200 · 1 条主评')
  expect(summary(200, '{"data":{"comments":[]}}')).toBe('通过 · 200 · 0 条主评')
  expect(summary(403, '{"code":403,"data":null}')).toBe('调用失败 · 403 · 评论响应异常')
  expect(summary(502, '测试原文')).toBe('调用失败 · 502 · 非 JSON')
})
