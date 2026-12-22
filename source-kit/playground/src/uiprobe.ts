import type { SourceContext } from '@oevery/qysg-source-kit'
import { defineSource, find } from '@oevery/qysg-source-kit'
import { action, communityPage, openPage, openSettings, page, paragraph, title } from '@oevery/qysg-source-kit/ui'
import { books, origin, trace } from '../data.ts'

const preferences = find.settings({
  mode: find.select({
    title: '页面主题',
    options: ['自动', '浅色', '深色'],
    default: '自动',
  }),
  density: find.select({
    title: '页面密度',
    options: ['舒适', '紧凑'],
    default: '舒适',
  }),
  layout: find.select({
    title: '默认布局',
    options: ['列表', '网格'],
    default: '列表',
  }),
})

async function theme(ctx: SourceContext) {
  const { mode, density } = await preferences.read(ctx)
  return {
    mode: ({ 自动: 'auto', 浅色: 'light', 深色: 'dark' } as const)[mode],
    density: density === '紧凑'
      ? 'compact' as const
      : 'comfortable' as const,
  }
}

const screens = {
  combined: '组合书库',
  independent: '独立搜索',
  partial: '部分组合',
  library: '分类书库',
  search: '纯搜索',
  retry: '翻页重试',
  components: '组件预览',
}
const entry = (key: keyof typeof screens) => find.button(screens[key], action('show', key), 'half')

export default defineSource({
  id: 'uiprobe',
  name: '轻悦 UI 探测 V4',
  url: origin,
  author: 'local',
  actions: {
    async show(ctx, input) {
      if (!Object.hasOwn(screens, input))
        return
      const label = screens[input as keyof typeof screens]
      await trace(ctx.cache, '源', `打开 ${label}`)
      await openPage(ctx, { title: label, input, theme: await theme(ctx) })
      await trace(ctx.cache, '源', `返回 ${label}`)
    },
    async settings(ctx) {
      const result = await openSettings(ctx, preferences, {
        title: '显示设置',
        header: title('阅读偏好'),
        theme: await theme(ctx),
        savedMessage: () => '显示设置已保存',
      })
      await trace(ctx.cache, '源', `设置 ${result}`)
    },
    async comments(ctx) {
      const html = communityPage({
        title: '评论社区',
        theme: await theme(ctx),
        header: title('云海来信'),
        tabs: [
          {
            id: 'book',
            comments: [
              {
                id: 'a',
                author: '迟雨',
                badge: '精读',
                content: '最喜欢邮局那段，雨声把两封信连了起来。',
                likes: 12,
                replies: [
                  { id: 'b', author: '白露', content: '重读才发现第一章已经写了地址。' },
                ],
              },
              { id: 'c', author: '林静', content: '想沿着这条旧路走一次。' },
            ],
          },
          {
            id: 'chapter',
            comments: [
              { id: 'd', author: '江远', content: '第二章的重逢让我想起了家乡。' },
            ],
          },
          {
            id: 'notes',
            label: '摘记',
            content: paragraph('车站尽头的灯，在雨里亮了一夜。'),
          },
        ],
      })
      await ctx.browser.startHtml({ title: '评论社区', html })
    },
    async report(ctx) {
      const logs = await Promise.all(['源', '页'].map(side => ctx.cache.get(`probe.log.${side}`)))
      const lines = logs.flatMap(log => log && log !== 'null'
        ? log.split('\n')
        : []).sort()
      const html = page({
        title: '诊断报告',
        theme: await theme(ctx),
        body: [
          title('轻悦 UI 探测 V4 · UTC'),
          paragraph(lines.join('\n') || '请先打开一个测试页面。'),
        ],
        styles: 'p{font:13px/1.8 ui-monospace,monospace;user-select:text}',
      })
      await ctx.browser.startHtml({ title: '诊断报告', html })
    },
  },
  operations: {
    async getDiscoveryEntries() {
      return [
        ...find.group('统一书库', [
          entry('combined'),
          entry('independent'),
          entry('partial'),
          entry('library'),
          entry('search'),
          entry('retry'),
        ]),
        ...find.group('页面与组件', [
          entry('components'),
          find.button('显示设置', action('settings'), 'half'),
          find.button('评论社区', action('comments'), 'half'),
          find.button('诊断报告', action('report'), 'half'),
        ]),
      ]
    },
    async search(_ctx, { keyword, page }) {
      return page === 1
        ? books.filter(book => book.name.includes(keyword) || book.author.includes(keyword))
        : []
    },
    async getBook(ctx, { bookUrl }) {
      const book = books.find(item => item.bookUrl === bookUrl)
      if (!book)
        throw new Error('book')
      await trace(ctx.cache, '源', `详情 ${book.name}`)
      return book
    },
    async getChapters(ctx, { tocUrl }) {
      await trace(ctx.cache, '源', '目录')
      return ['第一章 来信', '第二章 重逢'].map((name, index) => ({
        name,
        index,
        chapterId: `${tocUrl}/${index}`,
        tag: '',
        isVip: false,
        isPay: false,
        isVolume: false,
      }))
    },
    async getContent(ctx, { chapterId }) {
      await trace(ctx.cache, '源', '正文')
      return chapterId.endsWith('/0')
        ? '雨停了。邮递员推开门，在台阶上发现了一封信。'
        : '车站尽头的灯，在雨里亮了一夜。远处有人喊出了他的名字。'
    },
    getHelp() {
      return '离线模拟书籍。试搜「云海」或作者「江远」，翻页重试会在第二页首次加载时模拟失败。点击书籍后由轻悦处理详情和入架。'
    },
  },
})
