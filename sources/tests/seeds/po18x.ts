import type { TestSeeds } from '@oevery/qysg-source-kit'

export default {
  search: { keyword: '我的', page: 1 },
  getBook: { bookUrl: 'https://www.po18dd.com/info/75125.html' },
  getChapters: { tocUrl: 'https://www.po18dd.com/info/75125.html' },
  getContent: { chapterId: 'https://www.po18dd.com/html/75/75125/28288242.html' },
  browse: { url: 'https://www.po18dd.com/sort/9_0_0_lastupdate_{{page}}.html', page: 1 },
} satisfies TestSeeds
