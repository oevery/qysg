import type { SourceContext } from '@oevery/qysg-source-kit'
import type { Input, PageRecord, Result, Route } from './checks.ts'
import { action, bookIntro, chapterComments, commentBubble, createBook, createChapter, defineSource, find, openSettings } from '@oevery/qysg-source-kit'
import { bookAddress, environment, failure, isIssue, key, line, origin, revision, routes, runMain, sampleRoot, sdk, timed } from './checks.ts'
import { site } from './host.ts'

type Context = SourceContext<'probe' | 'settings'>
const preferences = find.settings({
  sample: find.select({
    title: '测试选项',
    options: ['甲', '乙', '丙'],
    default: '甲',
  }),
})
const samples = ['原生入口', '多层跳转'].map((name, index) => {
  const url = bookAddress(index + 1)
  return createBook({
    name: `V3 探测 · ${name}`,
    bookUrl: url,
    tocUrl: url,
    kind: '能力探测',
    author: '本地样书',
    latestChapterTitle: '第二章 · 缓存复测',
    intro: '点击书评测试半屏，进入阅读测试行内气泡与章末按钮。',
  })
})
function button(route: Route) {
  return find.button(routes[route], action('probe', route), 'half')
}

// 每个入口分别保留最近一次正常调用和异常，重复点击不会挤掉其他入口的超时记录。
let events: Record<string, string> = {}
function event(id: string, message: string) {
  events[id] = `${new Date().toISOString()} ${message}`
}

async function readEvents(ctx: Context): Promise<Record<string, string>> {
  const raw = await ctx.cache.get(key('actions'))
  const saved = raw
    ? JSON.parse(raw)
    : {}
  return {
    ...saved,
    ...events,
  }
}

async function report(ctx: Context) {
  const setting = await preferences.read(ctx).then(values => values.sample, failure)
  const history = Object.values(await readEvents(ctx).catch(() => events)).sort().reverse()
  const issues = history.filter(item => item.includes('调用失败'))
  const results: string[] = []
  const environments = new Map<string, { names: string[], rows: Result[] }>()
  for (const route of Object.keys(routes) as Route[]) {
    const title = routes[route]
    try {
      const raw = await ctx.cache.get(key(route))
      if (!raw || raw === 'null')
        continue
      const page: PageRecord = JSON.parse(raw)
      const details = page.environment.map(line).join('\n')
      const group = environments.get(details) ?? { names: [], rows: page.environment }
      group.names.push(title)
      environments.set(details, group)
      const summary = [`${title} · ${page.at}`]
      for (const row of page.rows) {
        if (isIssue(row.value))
          issues.push(`${title} · ${line(row)}`)
        else if (!['就绪事件', 'baseURI'].includes(row.label))
          summary.push(line(row))
      }
      results.push(summary.join('\n'))
    }
    catch {
      issues.push(`${title} · 调用失败 · 无法读取本页记录`)
    }
  }
  const details: string[] = []
  for (const { names, rows } of environments.values()) {
    const label = names.join('、')
    const unsupported = rows.filter(row => row.value === '不支持').map(row => row.label)
    if (unsupported.length)
      issues.push(`${label} · 不支持 · ${unsupported.join('、')}`)
    for (const row of rows.filter(row => row.value.startsWith('调用失败')))
      issues.push(`${label} · ${line(row)}`)
    const passed = rows.filter(row => row.value === '通过').map(row => row.label)
    if (passed.length)
      details.push(`${label} · 通过 · ${passed.join('、')}`)
  }
  if (!issues.length)
    issues.push('暂无异常记录')
  return [
    ['【异常与限制】', ...issues],
    ['【入口结果】', '半屏仅有派发记录时，请在半屏内复制检测结果。', ...results],
    ['【设置】', `设置回读 · ${setting}`],
    [
      '【最近动作】',
      ...history.filter(item => !item.includes('调用失败')),
    ],
    ['【环境】', ...details],
  ].filter(section => section.length > 1).map(section => section.join('\n')).join('\n\n')
}

async function launch(ctx: Context, name: string) {
  ctx.require(Object.hasOwn(routes, name) && name !== 'direct', 'probe.route')
  const route = name as Route
  const title = routes[route]
  const started = Date.now()
  const input: Input = { route, started, before: [] }
  if (route === 'main' || route === 'network') {
    input.before = await runMain(ctx, route === 'network')
    input.environment = environment(ctx)
  }
  if (route === 'cache') {
    const value = await timed(async () => {
      await ctx.cache.get(key('main'))
      return '通过'
    }, 2500)
    input.before = [
      { label: '开页前读缓存', value },
    ]
  }
  if (route === 'delay')
    await new Promise(resolve => setTimeout(resolve, 500))
  if (route === 'request' || route === 'introRequest') {
    input.before = [
      { label: '开页前 SDK', value: await timed(() => sdk(ctx)) },
    ]
  }
  input.opened = Date.now()
  let outcome = '半屏已派发'
  try {
    if (route === 'settings') {
      outcome = await openSettings(ctx, preferences, { title, page: 'settings' })
    }
    else if (route === 'url') {
      const url = ctx.page.url('probe', { title, input })
      await ctx.browser.sheet({ url, title })
    }
    else if (route === 'full' || route === 'related' || route === 'main' || route === 'network') {
      await ctx.page.open('probe', { title, input })
      outcome = '全屏已返回'
    }
    else {
      await ctx.page.sheet('probe', { title, url: site, input })
    }
    event(route, `${title} · ${outcome} · 前置 ${input.opened - started}ms · 返回 ${Date.now() - input.opened}ms`)
  }
  catch (error) {
    event(`${route}.error`, `${title} · ${failure(error)} · ${Date.now() - input.opened}ms`)
    throw error
  }
  finally {
    // 在开页返回后合并同版本的历史，避免给按钮增加前置等待。
    await readEvents(ctx).then(records => ctx.cache.set(key('actions'), JSON.stringify(records))).catch(() => {})
  }
}

export default defineSource({
  id: 'appprobe3',
  name: '轻悦能力探测 V3',
  url: origin,
  group: '本地探测',
  author: 'Local',
  cookieJar: false,
  enabledFind: true,
  pages: { probe: './panel.tsx', settings: './../settings.tsx' },
  actions: {
    probe: launch,
    async report(ctx) {
      await ctx.page.open('probe', {
        title: `V3 诊断报告 · ${revision}`,
        input: { route: 'report', report: await report(ctx) },
      })
    },
    async clear(ctx) {
      events = {}
      for (const id of [
        ...Object.keys(routes),
        'actions',
      ])
        await ctx.cache.remove(key(id))
      ctx.notify('已清除 V3 探测记录')
    },
  },
  operations: {
    async getDiscoveryEntries(ctx) {
      const url = ctx.page.url('probe', {
        title: routes.direct,
        input: { route: 'direct' },
      })
      return [
        ...find.group(`本机自检与记录 · ${revision}`, [
          button('main'),
          button('settings'),
          find.button('查看报告', action('report'), 'half'),
          find.button('清除记录', action('clear'), 'half'),
        ]),
        ...find.group('对照打开方式', [
          find.webview(routes.direct, url, { width: 'half' }),
          button('full'),
          button('sheet'),
          button('url'),
          find.list('E–H 原生样书', `${sampleRoot}/list`, 'half'),
        ]),
        ...find.group('开半屏前执行', [
          button('cache'),
          button('delay'),
        ]),
        ...find.group('联网 · AliceSW 公开书评', [
          button('network'),
          button('request'),
        ]),
      ]
    },
    async browse(_ctx, { page }) {
      return page === 1
        ? samples
        : []
    },
    async search(_ctx, { page, keyword }) {
      return page === 1
        ? samples.filter(book => `${book.name} ${book.author}`.toLowerCase().includes(keyword.toLowerCase()))
        : []
    },
    async getBook(ctx, { bookUrl }) {
      const book = samples.find(item => item.bookUrl === bookUrl)
      ctx.require(book, 'sample.book')
      event(book!.bookUrl, `${book!.name} · 详情`)
      return {
        ...book!,
        intro: bookIntro({
          summary: 'E 打开评论半屏。H 打开全屏后可继续点另一本样书。进入阅读查看 F、G。',
          actions: [
            {
              label: 'E 书评',
              action: action('probe', 'detail'),
            },
            {
              label: 'H 全屏',
              action: action('probe', 'related'),
            },
            {
              label: '联网后开',
              action: action('probe', 'introRequest'),
            },
          ],
        }),
      }
    },
    async getChapters(_ctx, { tocUrl }) {
      return ['第一章 · 点击测试', '第二章 · 缓存复测'].map((name, index) =>
        createChapter({ name, chapterId: `${tocUrl}/read/${index + 1}` }, index))
    },
    async getContent(ctx, { chapterId }) {
      const number = chapterId.endsWith('/1')
        ? '1'
        : '2'
      event(`chapter${number}`, `生成样章 ${number}`)
      const bubble = commentBubble({
        count: 3,
        action: action('probe', 'bubble'),
      })
      const end = chapterComments({
        count: 3,
        width: await ctx.screenWidth(),
        action: action('probe', 'end'),
      })
      return [
        `探测版本 · ${revision}`,
        `点击行尾气泡测试 G。${bubble}`,
        '下方章评按钮测试 F。重新打开已缓存章节后可以再次点击。',
        end,
      ].join('\r\n\r\n')
    },
    getHelp() {
      return '先做主源自检，再对照 A–D 和样书 E–H。B 全屏停留 60 秒后打开样书，试点书评和全屏。关闭后稍等几秒，查看报告。半屏无法保存时请直接复制。联网对照只统计公开书评。'
    },
  },
})
