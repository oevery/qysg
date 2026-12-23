# 展示与交互

简介和目录由 App 排版。正文中的气泡和章末按钮通过命名动作打开半屏，半屏可以显示评论或自定义页面。以下示例从 `@oevery/qysg-source-kit` 按需导入组件。

## 简介与目录

将 `bookIntro` 的返回值传给详情的 `intro`，将 `chapterTag` 的返回值传给章节的 `tag`。缺失的字段可以省略。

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

在主源用 `chapterComments({ count, action: action('comments', chapterId), width: await ctx.screenWidth() })` 构造章末按钮。行内气泡用 `commentBubble`。缓存中的动作可以跨实例执行。参数只携带公开标识，在 `actions` 处理器中校验后再请求或打开页面。

## 独立页面

普通源只需要 SDK 根入口。开发页面时安装 `preact@10`，在 TypeScript 配置里使用 `jsx: "react-jsx"`、`jsxImportSource: "preact"`，包含 `src/**/*.tsx`。主源只登记相对路径，避免 Node 导入书源时加载样式和页面。

```ts
import { action, defineSource, find } from '@oevery/qysg-source-kit'

export default defineSource({
  id: 'demo',
  name: '示例',
  url: 'https://example.org',
  pages: { browse: './browse.tsx', comments: './comments.tsx' },
  operations: {
    async getDiscoveryEntries() {
      return [
        find.button('浏览', action('browse'))
      ]
    },
  },
  actions: {
    async browse(ctx) {
      await ctx.page.open('browse', { title: '浏览' })
    },
    async comments(ctx, id) {
      if (/^\d+$/.test(id)) {
        await ctx.page.sheet('comments', {
          url: 'https://example.org',
          title: '章评',
          input: { id }
        })
      }
    },
  },
})
```

多文件源使用 `src/<id>/index.ts`，前台模块放入同级 `pages/`。在主源定义 `const pages = { comments: './pages/comments.tsx' } as const` 并传给 `defineSource`。提取动作时使用 `SourceContext<keyof typeof pages>`，让跨文件调用也能检查名称。

## 页面样式

用 `theme.mode` 指定 `auto`、`light` 或 `dark`。页面单选从 `/ui` 导入 `Select`，例如 `<Select label="排序" options={orders} value={order} onChange={setOrder} />`。选项可传键名到显示文本的映射或唯一字符串数组。使用组件状态提交选中值。弹层支持方向键、Home、End、Enter 和 Esc。

自定义表单使用 `qysg-input`、`qysg-button`、`qysg-link` 和 `qysg-switch`。单选和复选将原生输入与文字放进 `<label class="qysg-choice">`。滑块、进度和折叠说明分别给原生元素加 `qysg-range`、`qysg-progress`、`qysg-details`。主操作使用表单的提交按钮。

在 TSX 导入的 CSS 里通过 `:root` 或容器覆盖 `--qysg-control-height`、`--qysg-control-height-sm`、`--qysg-page-padding`、`--qysg-item-gap`、`--qysg-book-padding` 和 `--qysg-cover-width`。调整强调色时同时检查 `--qysg-accent`、`--qysg-on-accent` 和 `--qysg-accent-soft` 在明暗背景上的可读性。多个页面合并编译，局部调整使用容器限定范围。

## 浏览页

在主源旁创建 `browse.tsx`。默认卡片点击时调用 `app.openBook(bookUrl)`，主源还需实现对应的详情、目录和正文操作。用 `createBook` 构造数据，按站点实际返回值设置 `hasMore`。失败抛错，空结果返回空数组。

```tsx
import { createBook } from '@oevery/qysg-source-kit'
import { BrowsePage } from '@oevery/qysg-source-kit/ui'

const books = [
  createBook({ name: '云海来信', bookUrl: 'https://example.org/1' })
]

export default function Browse() {
  return (
    <BrowsePage
      search={{ mode: 'independent', history: true }}
      load={async (_ctx, { keyword }) => ({
        items: books.filter(book => book.name.includes(keyword)),
        hasMore: false,
      })}
    />
  )
}
```

组合查询用 `mode: 'combined'`，独立搜索用 `'independent'`，只保留指定条件用键数组。筛选键与排序保留键 `sort` 分开。正文请求函数可以在主源和页面共享，内存和 DOM 各自独立。

单选值从 `filters` 读取，多选组加 `multiple: true`，从 `selections` 读取数组。用 `onFilterOpen` 按需拉取标签，给多选组传 `options`、`loading`、`retry`。外部条件通过 `queryKey={[board, period]}` 触发重载。真实数量可通过 `total` 返回。

用 `PageHeader` 组织标题、副标题和操作，`Tabs` 管理面板。周期随榜单变化时用 `useSelection(options, fallback)` 保留有效选择，将返回的 `control` 展开传给 `Segmented`。空组的 `control` 和 `value` 为 `undefined`，隐藏控件并按站点规则处理请求参数。带排名的书籍用 `BookCard` 的 `leading`，角标用 `badge`。

作者等非书籍列表使用 `PagedList` 的 `load(page)`、`itemKey` 和 `renderItem`。`renderHeader` 可将 `refresh` 和 `loading` 传给 `PageHeader` 的 `onRefresh` 和 `loading`。用 `ListItem` 渲染行，外层用 `Drilldown` 包裹列表，通过子函数提供的 `open(item)` 进入 `detail(item)`，返回时恢复原列表和滚动位置。仓内可参考 PO18 找书、AliceSW 作品榜和作者榜。

## 按需加载评论

`comments.tsx` 默认导出 Preact 组件。通过 `useSource().input` 读取入口传来的 JSON，并校验结构。动态 `CommunityPage` 的 `load({ page, sort, parent })` 返回 `{ items, more, total? }`，提供 `total` 时显示评论总数。回复加载使用 `parent`。静态评论直接传入 `comments`，回复数取自内嵌的 `replies`。评论图片支持点击查看大图，头像缺失或加载失败时显示昵称首字。主评超过四行、回复超过三行可展开，分页回复在左侧继续加载，右侧收起后保留已读回复。多面板使用 `Tabs`，通过 `restoreScroll` 恢复每个面板的位置。

有真实评分时，给 `CommentItem` 传 `rating: { value: 4.5 }` 或 `rating: { value: 8.6, max: 10 }`。默认满分 5，组件按比例填充五颗星。真实零分显示空星，缺失评分应省略字段。非有限数、非正满分和越界评分会隐藏。自定义页面从 `/ui` 导入 `Rating`，使用 `<Rating value={8.6} max={10} compact />` 展示原始分数，颜色可覆盖 `--qysg-rating`。

```tsx
import { CommunityPage, useSource } from '@oevery/qysg-source-kit/ui'

export default function Comments() {
  const { input } = useSource()
  if (!input || typeof input !== 'object' || !('id' in input) || typeof input.id !== 'string')
    return <p>缺少章节标识</p>
  return <CommunityPage title={`章节 ${input.id}`} comments={[]} />
}
```

## 自定义半屏

页面使用 `useSource()` 获取 `http`、`cache`、`fetchPage`、`requestPage`、`parsePage`、`parseJson`、`require` 和 `app`。通过 `app.openBook(bookUrl)` 请求原生详情，`app.searchBooks(keyword)` 打开原生搜索。处理调用失败，入架状态以 App 为准。站点文本用 JSX 文本节点，避免注入可执行脚本。

## 发现设置页

从根入口导入 `find` 和 `openSettings`。用 `find.settings` 定义字段，注册 `pages: { settings: './settings.tsx' }`。页面模块写 `export { SettingsPage as default } from '@oevery/qysg-source-kit/ui'`。动作中调用 `await openSettings(ctx, group, { title: '设置', page: 'settings' })`。使用 `controls` 声明字段类型、格式及条件，开关对应两个选项。使用 `panels` 时面板 ID 唯一，每个字段恰好归属一个面板，`descriptions` 提供选项说明。保存时主源再次校验并提交，关闭即取消。

## 验证

先用 `pnpm exec qysg source inspect demo --json` 核对页面路径和动作。运行 `pnpm exec qysg source verify demo --details` 检查源、场景和 HTML 出口。项目根目录的 `qysg build` 构建整套产物。仓内用 `pnpm dev` 选择真实书源和主源动作，编辑页面输入。切换最终产物复查内联页面，运行 `pnpm test:browser` 检查探测页及 AliceSW 的设置、评论和热更新。原生回传、键盘与真实详情由轻悦验收。

## 页面操作与反馈

`BrowsePage` 的 `card(book, actions)` 可返回 `<BookCard book={book} {...actions}>…</BookCard>`，子元素放进度或自定义操作。透传 `actions` 可复用作者搜索和带慢调用提示的详情入口。独立卡片自定义 `onOpen` 时由回调负责互斥和失败提示。

底部菜单用 `Sheet`，长内容在标题和 `footer` 之间滚动。用 `notify` 给出当前页提示，需要提前结束时调用它返回的函数。

```tsx
import { Sheet, useSource } from '@oevery/qysg-source-kit/ui'
import { useRef } from 'preact/hooks'

export function ReadingMenu() {
  const dialog = useRef<HTMLDialogElement>(null)
  const { notify } = useSource()
  return (
    <>
      <button onClick={() => dialog.current?.showModal()}>阅读说明</button>
      <Sheet title="阅读说明" dialogRef={dialog}>
        <p>点击书名打开详情。</p>
        <button onClick={() => {
          dialog.current?.close()
          notify('已关闭阅读说明')
        }}
        >
          知道了
        </button>
      </Sheet>
    </>
  )
}
```
