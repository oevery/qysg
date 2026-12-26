import type { TestSeeds } from '@oevery/qysg-source-kit'

export default {
  search: { keyword: '我有墙头千千万', page: 1 },
  getBook: { bookUrl: 'https://www.yaoluku.com/book/3571/' },
  getChapters: { tocUrl: 'https://www.yaoluku.com/book/3571/' },
  getContent: { chapterId: 'https://www.yaoluku.com/book/3571/599078.html' },
  browse: { url: 'https://www.yaoluku.com/sort/5/{{page}}/', page: 1 },
} satisfies TestSeeds
