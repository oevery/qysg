# 原生展示与发现

原生阅读页和发现菜单使用 `@oevery/qysg-source-kit` 根入口。分类直达书单用 `find.list`，联动筛选和排行榜可通过 `find.webview` 配合 `ctx.page.url` 直开[独立页面](pages.md)。需要执行主源动作时用 `find.button`。

## 简介与目录

简介可传纯文本或 `{ html }`。将 `bookIntro` 的返回值传给详情的 `intro`，将 `chapterTag` 的返回值传给章节的 `tag`。缺失的字段可以省略。

```ts
import { bookIntro, chapterTag } from '@oevery/qysg-source-kit'

const intro = bookIntro({
  summary: '一封寄往春天的信。',
  updatedAt: '2026-12-08T15:21:32+08:00',
  chapterCount: 14,
  meta: ['评分 9.6', '3.2 万收藏'],
  fields: [
    { label: '作者', value: '青山', url: 'https://example.org/authors/7' },
    { label: '分类', value: '都市' },
  ],
  tags: [
    { label: '成长', url: 'https://example.org/tags/1' }
  ],
})

const tag = chapterTag({ wordCount: 4546, publishedAt: '2026-12-08 15:21' })
```

字段和标签提供 HTTP(S) 地址后可点击。自定义副标题可用 `formatMeta` 组合 `formatWordCount` 和 `formatDateTime` 的结果。时间保留站点时刻，默认精确到分钟。

`bookIntro` 自动清理纯文本简介。自行提取的正文可调用包根入口的 `cleanText`，统一换行，移除空行、行首尾空白、零宽空格和 BOM，保留组合表情。站点特有的广告和隐藏节点应在提取时处理。

## 章末按钮与缓存点击

在主源用 `chapterComments({ count, action: action('comments', chapterId), width: await ctx.screenWidth() })` 构造章末按钮。接口缺少计数仍需显示章评入口时传入 `showWithoutCount: true`。行内气泡用 `commentBubble`。缓存中的动作可以跨实例执行。参数只携带公开标识，在 `actions` 处理器中校验后再请求或打开页面。

章评动作的页面注册和参数校验见[全屏和半屏示例](pages.md#注册页面)。

## 发现菜单与设置

从 `--no-find` 骨架或离线示例扩展发现功能时，在书源定义中将 `enabledFind` 改为 `true`。构建后检查单源订阅 JSON 中的 `enabledExplore` 是否为 `true`。

`getDiscoveryEntries` 返回菜单。普通分类可用 `find.group('分类', [find.list('全部', '/all?page={{page}}')])` 生成。使用 `find.list` 时还需实现 `browse(ctx, { url, page })`，按地址和页码加载[书籍列表](parsing.md#搜索与发现列表)。

`getSearchFilter`、`getDiscoveryFilter` 返回筛选页 URL、Base64 HTML 的 data URL 或空串。

`find.group` 返回包含标题的数组。用 `find.title` 插入独立标题，`find.list`、`find.script` 和 `find.webview` 分别创建列表、脚本和网页。网页拦截用 `find.webview('登录', url, { intercept: true })`，配合 `shouldAllowNavigation`。宽度可选 `default`、`half`、`full`，下拉、输入和按钮仅支持前两种。

```ts
import type { SourceContext } from '@oevery/qysg-source-kit'
import { action, defineSource, find } from '@oevery/qysg-source-kit'

async function refresh(ctx: SourceContext, message: string) {
  try {
    await ctx.refreshExplore()
  }
  catch {
    ctx.notify(`${message}，请手动刷新发现页`)
    return
  }
  ctx.notify(`${message}，点击右上角刷新书单`)
}

const settings = find.settings({
  channel: find.select({
    title: '频道',
    options: ['全部', '文学'],
    default: '全部',
    action: action('changed'),
  }),
  keyword: find.input({
    title: '关键词',
    action: action('changed')
  }),
})

export default defineSource({
  id: 'demo',
  name: '示例',
  url: 'https://example.org',
  enabledFind: true,
  operations: {
    async getDiscoveryEntries(ctx) {
      return find.group('发现', [
        ...await settings.entries(ctx),
        find.button('恢复默认', action('reset')),
        find.webview('帮助', 'https://example.org/help'),
      ])
    },
  },
  actions: {
    async changed(ctx) {
      const { channel } = await settings.read(ctx)
      await refresh(ctx, `当前频道为${channel}`)
    },
    async reset(ctx) {
      await settings.reset(ctx)
      await refresh(ctx, '已恢复默认设置')
    },
  },
})
```

在 `browse`、`search` 等操作里用 `await settings.read(ctx)` 获取最新值。示例的 `channel` 推导为 `'全部' | '文学'`，`keyword` 为字符串。App 用控件标题作源内缓存键，改名后会读新键。标题应唯一，避开 `LoginInfo` 和自有缓存键。下拉保存选项文本。空值或过期选项回退到默认值，输入框缺省为空串。读取失败会抛出错误。重置只移除本组标题键。

macOS 轻悦时光 2.2.1213（294）可在「所有发现」中操作这些控件。实测 `ctx.refreshExplore()` 可让主发现页重取菜单，当前列表仍需手动刷新。保持列表地址稳定，按需提示读者刷新。该版本的原生输入框首次未显示默认值，重新打开后也未回显已保存文本。重启后仍可用 `settings.read(ctx)` 读取已保存值。需要查看或编辑原文时使用网页设置，恢复后用新操作核对缓存。

需要编辑和回显多个字段时，复用同一组设置键并接入[网页设置](ui.md#发现设置页)。

## 浏览器与存储

- 用 `const result = await ctx.browser.startHtml({ title, html })` 打开内置中文页面，确认后从返回的 HTML 读取页面标记。书源和页面脚本独立运行，持久化交给书源侧的 `ctx.cache`。
- `ctx.browser.open({ url, mimeType? })` 交给系统打开。`start({ url, title, headers?, intercept? })` 启动前台浏览器。`load({ url, script?, html?, body?, headers?, capture? })` 加载 WebView，可按地址或源码捕获。启用拦截时，在 `operations.shouldAllowNavigation(ctx, { url })` 返回是否放行。
- `ctx.cache.get/set/remove` 访问源内字符串存储。表单登录在 `login` 中通过 `await ctx.cache.getLoginInfo()` 读取输入。空值为 `null`，其他 JSON 值由书源校验字段。`ctx.cookie.get/set/remove` 按 URL 操作 Cookie，`getCookie/setCookie` 可指定名称。离线测试可向 `createRuntime` 注入所需服务，未注入的能力报告 `unsupported`。

实际 HTML 的离线验证覆盖回调和原生参数。登录表单 `select`、购买、朗读及事件的作者接口仍待 App 证据确认。图片布局、段评及点击行为需在目标 App 中验证。
