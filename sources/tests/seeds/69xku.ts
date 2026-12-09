import type { TestSeeds } from '@oevery/qysg-source-kit'

export default {
  search: { keyword: '我的', page: 1 },
  getBook: { bookUrl: 'https://www.69xku.com/book/3571/' },
  getChapters: { tocUrl: 'https://www.69xku.com/book/3571/' },
  getContent: { chapterId: 'https://www.69xku.com/book/3571/599078.html' },
  browse: { url: 'https://www.69xku.com/sort/1/{{page}}/', page: 1 },
} satisfies TestSeeds
