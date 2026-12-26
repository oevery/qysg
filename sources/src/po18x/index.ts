import type { SourceContext } from '@oevery/qysg-source-kit'
import { defineSource, extractChapters, find, readContent } from '@oevery/qysg-source-kit'
import { discoveryPage } from '../shared/discovery.ts'
import { baseUrl, browseBooks, chapterItems, detail, prepareChapterList, ranks, searchBooks } from './books.ts'

function checkAddress(ctx: SourceContext, url: string) {
  if (!url.startsWith(`${baseUrl}/`)) {
    ctx.notify('PO18 已更换站点，请重新搜索书名并换源，或刷新发现列表。')
    ctx.require(false, 'po18x.address')
  }
}

export default defineSource({
  name: 'PO18文学',
  id: 'po18x',
  url: baseUrl,

  pages: { browse: './pages/browse.tsx' },
  actions: {
    async browse(ctx) {
      await ctx.page.open('browse', { title: '找书' })
    },
    async author(ctx, name) {
      ctx.require(name.trim(), 'author.name')
      await ctx.page.open('browse', { title: '作者作品', input: name })
    },
  },
  operations: {
    getHelp() {
      return '默认按书名搜索，输入「作者：笔名」可按作者搜索。旧站书籍请重新搜索并换源。'
    },

    async search(ctx, { keyword, page }) {
      const author = /^作者[：:]\s*/.exec(keyword)
      const searchkey = keyword.slice(author?.[0].length ?? 0).trim()
      return (await searchBooks(ctx, searchkey, author ? 'author' : 'articlename', page)).items
    },

    async getBook(ctx, { bookUrl }) {
      checkAddress(ctx, bookUrl)
      return detail(ctx, await ctx.fetchPage(bookUrl, { debugType: 'info' }), bookUrl)
    },

    async getChapters(ctx, { tocUrl }) {
      checkAddress(ctx, tocUrl)
      const document = await ctx.fetchPage(tocUrl, { debugType: 'chapter' })
      const list = prepareChapterList(document)
      ctx.require(list, 'chapter.list')
      return extractChapters(ctx, list!, {
        baseUrl,
        container: 'dt',
        items: chapterItems,
        validation: 'named-items',
      })
    },

    async getContent(ctx, { chapterId }) {
      checkAddress(ctx, chapterId)
      const document = await ctx.fetchPage(chapterId, { debugType: 'content' })
      return readContent(ctx, document, '#content', { sanitize: true })
    },

    async getDiscoveryEntries(ctx) {
      return [
        discoveryPage(ctx, 'browse', '找书'),
        ...find.group('排行', Object.entries(ranks).map(([key, label]) => find.list(label, `${baseUrl}/top/${key}/{{page}}.html`))),
      ]
    },

    async browse(ctx, { url, page }) {
      checkAddress(ctx, url)
      return (await browseBooks(ctx, url, page)).items
    },
  },
})
