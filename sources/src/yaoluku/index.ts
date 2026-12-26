import { action, bookIntro, createBookDetail, decodeBase64Utf8, defineSource, extractChapters, readContent } from '@oevery/qysg-source-kit'
import { discoveryPage } from '../shared/discovery.ts'
import { baseUrl, browseBooks, categories, request, searchBooks, summary } from './books.ts'

const chapterLinks = '#ul_all_chapters li a[href]'

export default defineSource({
  name: '要撸小说',
  id: 'yaoluku',
  url: baseUrl,
  pages: { discover: './pages/discover.tsx' },
  actions: {
    async discover(ctx, tab) {
      await ctx.page.open('discover', {
        title: '要撸小说',
        input: { tab },
      })
    },
    async category(ctx, category) {
      ctx.require(/^[1-9]$/.test(category), 'category.id')
      await ctx.page.open('discover', {
        title: '找书',
        input: { category },
      })
    },
    async author(ctx, name) {
      ctx.require(name.trim(), 'author.name')
      await ctx.page.open('discover', {
        title: '作者作品',
        input: { author: name },
      })
    },
  },
  operations: {
    async getDiscoveryEntries(ctx) {
      return [
        discoveryPage(ctx, 'discover', '精选', 'featured', 'half'),
        discoveryPage(ctx, 'discover', '找书', 'browse', 'half'),
      ]
    },
    async search(ctx, { keyword, page }) {
      return (await searchBooks(ctx, keyword, page)).items
    },
    async browse(ctx, { url, page }) {
      return (await browseBooks(ctx, url, page)).items
    },
    async getBook(ctx, { bookUrl }) {
      const { page } = await request(ctx, bookUrl, { debugType: 'info' })
      const author = page.meta('og:novel:author')
      const kind = page.meta('og:novel:category')
      const category = categories.indexOf(kind)
      const wordCount = page.find('.novel_info_title p span:nth-child(2)').text()
      const actions = []
      if (author) {
        actions.push({
          label: author,
          action: action('author', author),
        })
      }
      if (category > 0) {
        actions.push({
          label: kind,
          action: action('category', String(category)),
        })
      }
      return createBookDetail(ctx, {
        bookUrl,
        tocUrl: bookUrl,
        name: page.meta('og:novel:book_name'),
        author,
        kind,
        wordCount,
        coverUrl: page.meta('og:novel:img'),
        latestChapterTitle: page.meta('og:novel:lastest_chapter_name'),
        intro: bookIntro({
          summary: summary(page.find('#info .intro').text({ layout: 'paragraphs' })),
          meta: [
            page.meta('og:novel:status'),
            wordCount,
          ],
          updatedAt: page.meta('og:novel:update_time'),
          chapterCount: page.findAll(chapterLinks).length,
          actions,
        }),
      })
    },
    async getChapters(ctx, { tocUrl }) {
      const { page } = await request(ctx, tocUrl, { debugType: 'chapter' })
      const chapters = extractChapters(ctx, page, {
        baseUrl,
        container: '#ul_all_chapters',
        items: chapterLinks,
        validation: 'named-items',
      })
      // 部分整书切片共用站点标题，按目录位置区分，保留所有链接。
      for (const chapter of chapters) {
        if (/_分节阅读_\d+$/.test(chapter.name))
          chapter.name = `分节阅读 ${chapter.index + 1}`
      }
      return chapters
    },
    async getContent(ctx, { chapterId }) {
      const { page, response } = await request(ctx, chapterId, { debugType: 'content' })
      let content = page.find('#article')
      if (content.exists() && !content.text()) {
        const script = response.text.match(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi)
          ?.find(block => /getElementById\(['"]article['"]\)\.innerHTML\s*=\s*decodeBase64Utf8\(encoded\)/.test(block))
        const encoded = script?.match(/\bvar\s+encoded\s*=\s*(['"])(.*?)\1/)?.[2]
        if (encoded !== undefined)
          content = ctx.parsePage(decodeBase64Utf8(encoded))
      }
      return readContent(ctx, page, content, { sanitize: true, baseUrl: chapterId, imageLayout: 'block' })
    },
  },
})
