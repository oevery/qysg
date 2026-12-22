import type { TestSeeds } from '@oevery/qysg-source-kit'

export const recommended = 'https://www.alicesw.homes'

export default {
  search: { keyword: '明月', page: 1 },
  getBook: { bookUrl: 'https://www.alicesw.com/books/766346' },
  getChapters: { tocUrl: 'https://www.alicesw.com/api/v1/books/47802/chapters?zh=hans' },
  // 正文由浏览器采集，见 content-live 和 content-illustrated 的 WebView 场景。
  browse: { url: 'https://www.alicesw.com/api/v1/operations/blocks/18/books?period=day&page={{page}}&page_size=12&zh=hans', page: 1 },
} satisfies TestSeeds
