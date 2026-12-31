import { defineSource } from '@oevery/qysg-source-kit'
import { discoveryPage } from '../shared/discovery.ts'
import { isLoggedIn, origin, siteFailure } from './api.ts'
import { channels, detail, isAuthor, search } from './books.ts'
import { isCommentTarget } from './comments.ts'
import { chapters, content } from './reader.ts'

export default defineSource({
  id: 'pixiv',
  name: 'Pixiv',
  url: origin,
  enabledLogin: true,
  cookieJar: true,
  pages: { discover: './pages/discover.tsx', comments: './pages/comments.tsx' },
  actions: {
    async comments(ctx, input) {
      const target: unknown = JSON.parse(input)
      ctx.require(isCommentTarget(target), 'comments.input')
      await ctx.page.sheet('comments', { url: origin, title: '作品评论', input: target })
    },
    async discover(ctx, tab) {
      await ctx.page.open('discover', {
        title: 'Pixiv',
        input: { tab },
      })
    },
    async author(ctx, input) {
      const author: unknown = JSON.parse(input)
      ctx.require(isAuthor(author), 'author.input')
      await ctx.page.open('discover', {
        title: '作者作品',
        input: { author },
      })
    },
  },
  operations: {
    async getDiscoveryEntries(ctx) {
      return Object.entries(channels).map(([tab, title]) => discoveryPage(ctx, 'discover', title, tab))
    },
    async search(ctx, { keyword, page }) {
      const type = await ctx.getSearchType()
      const word = keyword.trim()
      if (!word || type === 'audio')
        return []
      if (type !== 'all')
        return search(ctx, word, page, type === 'comic')
      const [novels, comics] = await ctx.parallel([false, true], comic => search(ctx, word, page, comic).catch(siteFailure))
      if (!Array.isArray(novels) && !Array.isArray(comics))
        throw novels
      return [novels, comics].flatMap(result => Array.isArray(result)
        ? result
        : [])
    },
    async getBook(ctx, { bookUrl }) {
      return detail(ctx, bookUrl)
    },
    async getChapters(ctx, { tocUrl }) {
      return chapters(ctx, tocUrl)
    },
    async getContent(ctx, { chapterId }) {
      return content(ctx, chapterId)
    },
    async getLogin() {
      return { kind: 'webview', url: 'https://accounts.pixiv.net/login' }
    },
    login: isLoggedIn,
    getHelp() {
      return '在发现页选择小说、漫画或插画。输入关键词后可切换频道继续搜索，清空后回到原列表。可通过右上角的账号入口登录 Pixiv。'
    },
  },
})
