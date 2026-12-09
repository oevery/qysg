import type { TestSeeds } from '@oevery/qysg-source-kit'

export default {
  search: { keyword: '我的', page: 1 },
  getBook: { bookUrl: 'https://aabook.xyz/book-6580.html' },
  getChapters: { tocUrl: 'https://aabook.xyz/chapterList-6580.html' },
  getContent: { chapterId: 'https://aabook.xyz/read-462749.html' },
  browse: { url: 'https://aabook.xyz/category.html?pageNum={{page}}&pageSize=30&catId=dushi&size=-1&isFinish=-1&updT=-1&orderBy=-1', page: 1 },
} satisfies TestSeeds
