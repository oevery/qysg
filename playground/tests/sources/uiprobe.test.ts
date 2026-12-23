// @vitest-environment node

import { createRuntime } from '@oevery/qysg-source-kit/testing'
import { expect, it } from 'vitest'
import source from '../../src/uiprobe.ts'

it('模拟书籍可从搜索进入详情、目录和两章正文', async () => {
  const cache = new Map<string, string>()
  const runtime = createRuntime(source, {
    transport: {
      async request() { throw new Error('离线探测包意外联网') },
    },
    cache: {
      get: async key => cache.get(key) ?? null,
      set: async (key, value) => cache.set(key, value),
    },
  })
  const [match] = await runtime.execute('search', { keyword: '云海', page: 1 })
  const book = await runtime.execute('getBook', { bookUrl: match.bookUrl })
  expect(book.name).toBe('云海来信')
  const chapters = await runtime.execute('getChapters', { tocUrl: book.tocUrl })
  expect(chapters.map(chapter => chapter.name)).toEqual(['第一章 来信', '第二章 重逢'])
  const content = await Promise.all(chapters.map(chapter => runtime.execute('getContent', chapter)))
  expect(content[0]).toContain('邮递员')
  expect(content[1]).toContain('车站')
})
