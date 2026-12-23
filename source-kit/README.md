# @oevery/qysg-source-kit

使用 TypeScript 编写轻悦时光书源。用 `qysg` 命令生成骨架、验证和构建。按任务选择公开入口。

| 任务 | 导入路径 | 常用 API |
| --- | --- | --- |
| 定义书源、请求与解析 | `@oevery/qysg-source-kit` | `defineSource`、`readContent`、`cleanText` |
| 原生展示与设置 | `@oevery/qysg-source-kit` | `action`、`bookIntro`、`chapterTag`、`openSettings` |
| Preact 页面 | `@oevery/qysg-source-kit/ui` | `LibraryPage`、`CommunityPage`、`SettingsPage`、`useSource` |
| Vite 开发 | `@oevery/qysg-source-kit/vite` | `qysg()`、`previewSources(root)` |
| 离线测试 | `@oevery/qysg-source-kit/testing` | `createRuntime`、`runSource` |

## 安装与配置

使用 Node.js 24，在自己的 ESM 项目中运行 `pnpm add @oevery/qysg-source-kit`。已安装的验证工具说明、TypeScript 配置和离线示例步骤见包内 `skills/qysg-source-authoring/references/getting-started.md`。

需要让项目中的 Agent 使用书源开发 Skill 时，从已安装的包导入与库版本配套的 Skill 和手册。在消费项目根目录运行：

```sh
npx skills add ./node_modules/@oevery/qysg-source-kit/skills/qysg-source-authoring
```

维护仓库时也可以直接从 GitHub 安装 `main` 上的开发版 Skill：

```sh
npx skills add oevery/qysg --skill qysg-source-authoring
```

## 编写一个书源

项目通过 `export default defineConfig({ baseUrl, sourceDefaults })` 配置部署地址和共用元数据。书源用 `defineSource({ id, name, url, operations })` 定义，每个操作通过 `(ctx, input)` 获取上下文和具名输入。随包的 `skills/qysg-source-authoring/examples/offline/` 包含可以直接回放、验证和构建的最小正文项目。

包内 `skills/qysg-source-authoring/references/` 提供两份专题手册。

- **HTTP 与会话**（`http.md`）介绍 `ctx.http.create`、登录态、请求体和编码。
- **展示与交互**（`ui.md`）演示简介、目录、正文气泡和章末按钮，以及如何组合自定义页面、按需加载评论和编辑发现设置。

已有项目升级时，按[迁移指南](MIGRATION.md)调整配置、源操作和命令。

## 构建与离线验证

使用 `pnpm exec qysg source replay <场景文件>` 离线重放单个场景。运行 `pnpm exec qysg source verify <id>` 检查类型、书源测试、默认场景和生成 HTML 的 App 出口，失败时可加 `--details` 查看定位信息。`pnpm exec qysg build` 生成 HTML 和订阅 JSON。进一步操作见包内 `skills/qysg-source-authoring/references/offline-verification.md`。

## 统一书库与独立页面

动态页面项目安装 `pnpm add preact@10`。在 tsconfig 中设置 `jsx: "react-jsx"`、`jsxImportSource: "preact"` 并包含 `src/**/*.tsx`。主源在发现菜单里注册命名动作。`src/demo.ts` 可以这样打开前台 WebView。

```ts
import { action, defineSource, find } from '@oevery/qysg-source-kit'

export default defineSource({
  id: 'demo',
  name: '示例书库',
  pages: { library: './library.tsx' },
  url: 'https://example.invalid',
  operations: {
    async getDiscoveryEntries() {
      return [
        find.button('进入书库', action('library'))
      ]
    },
  },
  actions: {
    async library(ctx) {
      await ctx.page.open('library', {
        title: '书库',
        theme: { mode: 'auto' }
      })
    },
  },
})
```

在主源旁创建 `src/library.tsx`，路径相对于源入口。以下示例提供可直接筛选的本地书单，接入站点时可用 `ctx.requestPage` 或 `ctx.http` 加载每一页。

```tsx
import type { LibraryOptions } from '@oevery/qysg-source-kit/ui'
import { createBook } from '@oevery/qysg-source-kit'
import { LibraryPage } from '@oevery/qysg-source-kit/ui'

const books = [
  createBook({
    name: '云海来信',
    author: '江远',
    kind: '幻想',
    bookUrl: 'https://example.invalid/1'
  }),
  createBook({
    name: '第三座岛',
    author: '迟雨',
    kind: '科幻',
    bookUrl: 'https://example.invalid/2'
  }),
]

const options: LibraryOptions = {
  search: {
    scopes: { title: '书名', author: '作者' },
    authorScope: 'author',
    mode: 'combined',
    history: true,
  },
  filters: [
    {
      key: 'kind',
      label: '分类',
      options: { all: '全部', 幻想: '幻想', 科幻: '科幻' }
    },
  ],
  async load(ctx, { keyword, scope, filters }) {
    const items = books.filter(book =>
      (scope === 'author'
        ? book.author
        : book.name).includes(keyword)
      && (filters.kind === 'all' || filters.kind === book.kind))
    return { items, hasMore: false }
  },
}

export default function Library() {
  return <LibraryPage {...options} />
}
```

用 `pnpm exec qysg source inspect demo --json` 核对入口、页面、动作和操作。页面名从 `pages` 推导到 `actions` 和 `operations`。抽取跨文件函数时可把声明命名为 `const pages = { library: './pages/library.tsx' } as const`，再用 `SourceContext<keyof typeof pages>` 保留约束。运行 `pnpm exec qysg source verify demo --details` 查看页面构建诊断。

`qysg build` 在内存中编译页面和主源。两端可导入同一份查询函数，运行时通过源内缓存共享持久化数据。页面通过 `useSource().input` 取得可序列化输入，使用前按实际结构校验。半屏用 `ctx.page.sheet(name, { url, title, input })` 指定原点。

| 使用场景 | 配置 |
|---|---|
| 搜索与筛选同时生效 | `search.mode: 'combined'`，默认值 |
| 关键词搜索走独立接口 | `search.mode: 'independent'`，清空后恢复书库与滚动位置 |
| 搜索只允许部分条件 | `search.mode: ['kind', 'sort']`，仅将这些条件传给加载函数 |
| 纯分类或纯搜索 | 省略 `search` 或设置 `search.only: true` |
| 历史记录 | `search.history: true` 保存最近十组关键词和范围，也可传入源内缓存键 |
| 默认排序 | `sort: { label: '排序', options: { new: '最新', hot: '热门' }, default: 'new' }` |

`filters` 的键须唯一，`sort` 为排序保留。每组默认选中第一项，可通过 `default` 指定选项键。加载函数接收从 1 开始的 `page`，成功时返回 `{ items, hasMore }`，失败时抛错以保留当前列表并显示重试。书籍按 `bookUrl` 去重。默认卡片显示纯文本简介和普通 HTTP(S) 封面。点击书籍默认调用 `ctx.app.openBook(bookUrl)`，实际详情和阅读需要主源实现 `getBook`、`getChapters`、`getContent`。可用 `open` 回调定制点击动作。入架以 App 界面为准。

在 `LibraryPage` 上使用 `card={(book, actions) => <BookCard book={book} {...actions}><small>已收藏</small></BookCard>}` 添加进度或标签。`BookCard` 从 `@oevery/qysg-source-kit/ui` 导入。自绘卡片可直接调用 `actions.onOpen(book.bookUrl)`，配置了 `search.authorScope` 时可调用 `actions.onAuthor?.(book.author)`。列表动作和独立卡片的默认动作每页同时只打开一本书，调用较慢时显示提示，失败后允许重试。独立使用 `BookCard` 并传入自定义 `onOpen` 时，由回调负责互斥和失败反馈。

单选使用 `/ui` 的 `Select`，例如 `<Select label="排序" value={sort} options={{ recent: '最近更新', words: '字数最多' }} onChange={setSort} />`。组件使用受控值，选中后立即回调，取消保留原值。传入字符串数组时以文本作为值。

打开页面时用 `theme.mode` 选择跟随系统（`auto`）、浅色（`light`）或深色（`dark`）。页面默认边距 12px，控件最小高度 36px，列表封面宽 64px，标题和简介各显示一行，网格标题最多两行。调整间距或颜色时，在页面组件里 `import './theme.css'`，按需覆盖变量。多个页面共用一份样式时，给局部覆盖加上页面容器选择器。

```css
/* theme.css */
:root {
  --qysg-page-padding: 16px;
  --qysg-control-height: 40px;
  --qysg-cover-width: 72px;
}
```

从 `/ui` 导入只读 `Rating`。`<Rating value={4.5} />` 按五分制展示五星，`<Rating value={8.6} max={10} compact />` 显示星标和原始分数。书评可传 `rating: { value: 8.6, max: 10 }`，没有分数时省略该字段。

表单提交、评论分页和自定义页面见 [展示与交互](skills/qysg-source-authoring/references/ui.md)。
