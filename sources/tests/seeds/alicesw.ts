import type { TestSeeds } from '@oevery/qysg-source-kit'

export const recommended = 'https://www.alicesw6.homes'

export default {
  search: { keyword: '明月', page: 1 },
  getBook: { bookUrl: 'https://www.alicesw.com/books/766346' },
  getChapters: { tocUrl: 'https://www.alicesw.com/api/v1/books/47802/chapters?zh=hans' },
  getContent: { chapterId: 'https://www.alicesw.com/read/71323298' },
  browse: { url: 'https://www.alicesw.com/api/v1/operations/blocks/18/books?period=day&page={{page}}&page_size=12&zh=hans', page: 1 },
} satisfies TestSeeds
