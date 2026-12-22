# @oevery/qysg-source-kit

使用 TypeScript 编写轻悦时光书源。用 `qysg` 命令生成骨架、验证和构建。按任务选择公开入口。

| 任务 | 导入路径 | 常用 API |
| --- | --- | --- |
| 定义书源、请求与解析 | `@oevery/qysg-source-kit` | `defineSource`、`readContent`、`cleanText` |
| 展示与交互 | `@oevery/qysg-source-kit/ui` | `bookIntro`、`page`、`tabs`、`openPage`、`libraryPage`、`communityPage`、`openSettings` |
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

主源在发现菜单里注册命名动作。`src/demo.ts` 可以这样打开前台 WebView。

```ts
import { defineSource, find } from '@oevery/qysg-source-kit'
import { action, openPage } from '@oevery/qysg-source-kit/ui'

export default defineSource({
  id: 'demo',
  name: '示例书库',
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
      await openPage(ctx, {
        title: '书库',
        theme: { density: 'comfortable' }
      })
    },
  },
})
```

在项目根目录创建 `pages/demo.ts`。文件名匹配书源 id。以下示例提供可直接筛选的本地书单，接入站点时可用 `ctx.requestPage` 或 `ctx.http` 加载每一页。

```ts
import { createBook } from '@oevery/qysg-source-kit'
import { libraryPage } from '@oevery/qysg-source-kit/ui'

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

export default libraryPage({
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
})
```

`qysg build` 分别编译两个入口。共享查询和解析函数可抽到普通模块，在两端导入。`openPage` 的 `input` 字符串通过 `ctx.input` 传入。前台使用单独的内存，源内缓存通过 `ctx.cache` 共享。需要自定义交互时可默认导出 `PageEntry`，在 `ctx.root` 内渲染或调用 `mountLibrary(ctx, options)`。

| 使用场景 | 配置 |
|---|---|
| 搜索与筛选同时生效 | `search.mode: 'combined'`，默认值 |
| 关键词搜索走独立接口 | `search.mode: 'independent'`，清空后恢复书库与滚动位置 |
| 搜索只允许部分条件 | `search.mode: ['kind', 'sort']`，仅将这些条件传给加载函数 |
| 纯分类或纯搜索 | 省略 `search` 或设置 `search.only: true` |
| 历史记录 | `search.history: true` 保存最近十组关键词和范围，也可传入源内缓存键 |
| 默认排序 | `sort: { label: '排序', options: { new: '最新', hot: '热门' }, default: 'new' }` |

`filters` 的键须唯一，`sort` 为排序保留。每组默认选中第一项，可通过 `default` 指定选项键。加载函数接收从 1 开始的 `page`，成功时返回 `{ items, hasMore }`，失败时抛错以保留当前列表并显示重试。书籍按 `bookUrl` 去重。默认卡片显示纯文本简介和普通 HTTP(S) 封面。`card` 可返回自定义插槽。点击书籍默认调用 `ctx.openBook(bookUrl)`，实际详情和阅读需要主源实现 `getBook`、`getChapters`、`getContent`。可用 `open` 回调定制点击动作。入架以 App 界面为准。

`page`、`openPage`、`communityPage` 和 `openSettings` 共用 `theme`，支持 `mode`（`auto`、`light`、`dark`）、`density`（`compact`、`comfortable`）、数字圆角 `radius` 及浅深色强调色 `accent`、`darkAccent`（三位或六位十六进制）。`choices` 传字符串为单选，传数组为多选。`sheet`、`dialog`、`actionSheet` 生成原生 HTML 对话框，使用 `showModal()` 展示，操作菜单用 `close` 事件读取 `returnValue`。站点文本使用 `text` 转义，`html` 限可信片段。
