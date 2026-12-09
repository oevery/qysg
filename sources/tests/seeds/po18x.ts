import type { TestSeeds } from '@oevery/qysg-source-kit'

export default {
  search: { keyword: '我的', page: 1 },
  getBook: { bookUrl: 'https://wap.po18x.vip/book/123027/' },
  getChapters: { tocUrl: 'https://wap.po18x.vip/123/123027/' },
  getContent: { chapterId: 'https://wap.po18x.vip/123/123027/24648456.html' },
  browse: { url: 'https://wap.po18x.vip/sort/1_{{page}}/', page: 1 },
} satisfies TestSeeds
