import type { SourceContext } from '@oevery/qysg-source-kit'
import type { RelatedKind } from './books.ts'
import { action, bookIntro, createBookDetail, defineSource, resolvePagination } from '@oevery/qysg-source-kit'
import { discoveryPage } from '../shared/discovery.ts'
import { bookLinks, browseBooks, categories, hasRelated, readAuthor, searchBooks } from './books.ts'
import { chapters, readChapter } from './reader.ts'
import { baseUrl, originFor, routeActions, routeEntries, routeUrl } from './routes.ts'

async function openRelated(ctx: SourceContext<'related'>, kind: RelatedKind, id: string) {
  ctx.require(/^\d+$/.test(id), 'related.id')
  await ctx.page.open('related', {
    title: kind === 'author'
      ? '作者作品'
      : '相关推荐',
    input: { kind, id },
  })
}

async function detail(ctx: SourceContext, bookUrl: string) {
  const origin = await originFor(ctx)
  const document = await ctx.fetchPage(routeUrl(ctx, origin, bookUrl), { debugType: 'info' })
  const author = readAuthor(document)
  const info = new Map<string, string>()
  for (const row of document.findAll('.zuopinxinxi .xinxi_content li')) {
    const pair = row.text().match(/^([^：:]+)[：:](.+)$/)
    if (pair)
      info.set(pair[1].trim(), pair[2].trim())
  }
  const kind = info.get('作品分类') ?? ''
  const category = Object.keys(categories).find(key => categories[key] === kind)
  const clicks = info.get('总点击')
  const id = bookUrl.match(/book-(\d+)\.html/)?.[1]
  const actions = []
  if (id && author && hasRelated(document, 'author')) {
    actions.push({
      label: author,
      action: action('author', id),
    })
  }
  if (category) {
    actions.push({
      label: kind,
      action: action('category', category),
    })
  }
  if (id && hasRelated(document, 'recommendations')) {
    actions.push({
      label: '相关推荐',
      action: action('recommendations', id),
    })
  }

  return createBookDetail(ctx, {
    bookUrl,
    name: document.find('.book_name').text(),
    author,
    kind,
    tocUrl: document.find('.xiaoshuomulu a').url(baseUrl) || (id
      ? bookLinks(origin, id).tocUrl
      : bookUrl),
    coverUrl: document.find('.book_info_top_l > img').url(origin, 'src'),
    wordCount: info.get('总字数') ?? '',
    latestChapterTitle: document.find('.new_zhangjie1 .dt_l a').text(),
    intro: bookIntro({
      summary: document.find('.jianjieneirong').text(),
      meta: [
        info.get('作品状态'),
        clicks && `${clicks} 次点击`,
      ],
      updatedAt: document.find('.new_zhangjie1 .dt_r').text(),
      actions,
    }),
  })
}

export default defineSource({
  name: '疯情书库',
  id: 'fqsk',
  url: baseUrl,
  pages: {
    settings: './pages/settings.tsx',
    discover: './pages/discover.tsx',
    related: './pages/related.tsx',
  },
  actions: {
    ...routeActions,
    async discover(ctx, tab) {
      await ctx.page.open('discover', {
        title: '疯情书库',
        input: { tab },
      })
    },
    async category(ctx, category) {
      ctx.require(Object.hasOwn(categories, category), 'category.id')
      await ctx.page.open('discover', {
        title: '找书',
        input: { category },
      })
    },
    author(ctx, id) {
      return openRelated(ctx, 'author', id)
    },
    recommendations(ctx, id) {
      return openRelated(ctx, 'recommendations', id)
    },
  },
  operations: {
    async getDiscoveryEntries(ctx) {
      return [
        discoveryPage(ctx, 'discover', '找书', 'browse', 'half'),
        discoveryPage(ctx, 'discover', '作品榜', 'books', 'half'),
        ...await routeEntries(ctx),
      ]
    },
    async search(ctx, { keyword, page }) {
      return (await searchBooks(ctx, await originFor(ctx), keyword, page)).items
    },
    async getBook(ctx, { bookUrl }) {
      return detail(ctx, bookUrl)
    },
    async getChapters(ctx, { tocUrl }) {
      return chapters(ctx, await originFor(ctx), tocUrl)
    },
    async getContent(ctx, { chapterId }) {
      return readChapter(ctx, await originFor(ctx), chapterId)
    },
    // 旧版发现菜单可由 App 缓存。
    async browse(ctx, { url, page }) {
      const origin = await originFor(ctx)
      const target = routeUrl(ctx, origin, resolvePagination(url, page))
      return (await browseBooks(ctx, origin, target, page)).items
    },
  },
})
