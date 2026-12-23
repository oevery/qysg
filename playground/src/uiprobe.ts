import { action, defineSource, find, openSettings } from '@oevery/qysg-source-kit'
import { books, origin, trace } from '../data.ts'

const preferences = find.settings({
  mode: find.select({
    title: '页面主题',
    options: ['自动', '浅色', '深色'],
    default: '自动',
  }),
  history: find.select({
    title: '记录搜索历史',
    options: ['关闭', '开启'],
    default: '开启',
  }),
  layout: find.select({
    title: '默认布局',
    options: ['列表', '网格'],
    default: '列表',
  }),
})

function theme({ mode }: Awaited<ReturnType<typeof preferences.read>>) {
  return {
    mode: ({ 自动: 'auto', 浅色: 'light', 深色: 'dark' } as const)[mode],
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
  name: '轻悦 UI 探测 V5',
  url: origin,
  author: 'local',
  pages: {
    report: './report.tsx',
    components: './components.tsx',
    library: './library.tsx',
    settings: './settings.tsx',
    comments: './comments.tsx',
  },
  actions: {
    async show(ctx, input) {
      if (!Object.hasOwn(screens, input))
        return
      const label = screens[input as keyof typeof screens]
      await trace(ctx.cache, '源', `打开 ${label}`)
      const settings = await preferences.read(ctx)
      await ctx.page.open(input === 'components'
        ? 'components'
        : 'library', {
        title: label,
        input: {
          screen: input,
          ...settings,
        },
        theme: theme(settings),
      })
      await trace(ctx.cache, '源', `返回 ${label}`)
    },
    async settings(ctx) {
      const result = await openSettings(ctx, preferences, {
        title: '显示设置',
        page: 'settings',
        controls: {
          history: { type: 'switch' },
        },
        theme: theme(await preferences.read(ctx)),
        savedMessage: () => '显示设置已保存',
      })
      await trace(ctx.cache, '源', `设置 ${result}`)
    },
    async comments(ctx) {
      await ctx.page.open('comments', {
        title: '评论社区',
        theme: theme(await preferences.read(ctx)),
      })
    },
    async report(ctx) {
      const logs = await Promise.all(['源', '页'].map(side => ctx.cache.get(`probe.log.${side}`)))
      const lines = logs.flatMap(log => log && log !== 'null'
        ? log.split('\n')
        : []).sort()
      await ctx.page.open('report', {
        title: '诊断报告',
        theme: theme(await preferences.read(ctx)),
        input: lines,
      })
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
