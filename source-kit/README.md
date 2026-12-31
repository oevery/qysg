# @oevery/qysg-source-kit

用 TypeScript 编写轻悦时光书源。先实现一个搜索、目录或正文操作，用离线响应检查结果，再用 `qysg` 生成书源 HTML 和供 App 导入的 JSON 文件。

[编写第一个书源](#安装与配置) · [自定义页面](#浏览页与独立页面) · [作者手册](#作者手册) · [安装 Agent Skill](#安装-agent-skill)

## 可以做什么

- **解析站点**　用同一个请求上下文处理 HTTP、会话和编码，从 HTML 或 JSON 提取书籍、章节和正文。
- **复用状态**　用 `defineStore` 在同一实例下合并取票、串行更新状态，按字段选择是否写入源内 Cache。
- **接入轻悦时光**　为简介和章节添加动作，在发现菜单中放置分类、设置或独立页面入口。
- **组合页面**　用 Preact 组合搜索、筛选、分页列表和评论。书源决定榜单与查询参数，组件负责分页、重试和返回时恢复列表位置。
- **离线验证**　用 CLI 生成骨架、回放已保存的响应，并检查生成的 HTML 能否按 App 协议返回结果。

下图展示了示例书源如何组合榜单、作者列表和作品页。截图使用离线演示数据。

![从作品榜切换到作者榜，再打开作者作品](https://raw.githubusercontent.com/oevery/qysg/main/docs/assets/rankings.webp)

## 安装与配置

在 Node.js 24 的 ESM 项目中运行 `pnpm add @oevery/qysg-source-kit`。在项目根目录创建 `qysg.config.ts`，将 `baseUrl` 换成实际托管地址。

```ts
import { defineConfig } from '@oevery/qysg-source-kit'

export default defineConfig({ baseUrl: 'https://reader.example.invalid' })
```

## 编写一个书源

将以下示例保存为 `src/demo.ts`。源 ID 与文件名一致。示例假设章节页的正文在 `article` 中，实际使用时替换站点地址和选择器。

```ts
import { defineSource, readContent } from '@oevery/qysg-source-kit'

export default defineSource({
  id: 'demo',
  name: '示例',
  url: 'https://example.invalid',
  enabledFind: false,
  operations: {
    async getContent(ctx, { chapterId }) {
      const page = await ctx.fetchPage(chapterId)
      return readContent(ctx, page, 'article', { baseUrl: chapterId, imageLayout: 'block' })
    },
  },
})
```

## 构建与离线验证

运行 `pnpm exec qysg build`，在 `dist/html/demo.html` 查看书源页面，在 `dist/json/` 查看单源和合集的导入文件。构建会替换整个输出目录。

要从空项目验证完整链路，按随包手册 `skills/qysg-source-authoring/references/getting-started.md` 的「跑通离线示例」复制测试与响应，运行回放和 `pnpm exec qysg source verify demo`。回放正文应为「第一章」。

用同一份样本定位选择器、过滤和解析开销。前两条命令直接读取 HTML，第三条回放书源操作。加 `--details` 可查看实际文本。

```sh
pnpm exec qysg html query tests/fixtures/demo/content.html --selector 'article p'
pnpm exec qysg html content tests/fixtures/demo/content.html --selector article --explain
pnpm exec qysg source inspect demo --scenarios
pnpm exec qysg source replay tests/fixtures/demo/content.scenario.json --profile
```

已有同一本书的列表、详情、目录和正文场景时，运行 `pnpm exec qysg source check <id>` 离线核对标识和章节衔接。`source verify <id> --profile` 另检查目标源测试和实际 HTML，报告请求和产物体积。详见随包手册 `skills/qysg-source-authoring/references/offline-verification.md`。

## 公共入口

| 任务 | 导入路径 | 常用 API |
| --- | --- | --- |
| 定义书源、请求与解析 | `@oevery/qysg-source-kit` | `defineSource`、`defineStore`、`extractChapters`、`readContent`、`readTextContent` |
| 原生展示与设置 | `@oevery/qysg-source-kit` | `action`、`bookIntro`、`chapterTag`、`openSettings` |
| Preact 页面 | `@oevery/qysg-source-kit/ui` | `BrowsePage`、`CommunityPage`、`SettingsPage`、`useSource` |
| Vite 开发 | `@oevery/qysg-source-kit/vite` | `qysg()`、`previewSources(root)` |
| 离线测试 | `@oevery/qysg-source-kit/testing` | `replaySource`、`runSource`、`createRuntime` |

## 浏览页与独立页面

需要自定义界面时运行 `pnpm add preact@10`。从上面的正文示例继续时，将 `enabledFind` 改为 `true`。在主源的 `pages` 中声明 `{ browse: './browse.tsx' }`，通过 `getDiscoveryEntries` 返回绑定命名动作的按钮，在动作中调用 `await ctx.page.open('browse', { title: '找书' })`。

将下面的组件保存为 `src/browse.tsx`。示例在本地按书名搜索，接入站点时可将 `load` 换成分页请求。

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

封面需要指定请求头时，将 `coverUrl` 设为 `{ url, headers: { Referer: 'https://example.org/' } }`。`BookCard` 会在封面接近视口时通过页面 HTTP 请求图片，在同一页面内按地址和请求头合并请求、缓存结果。每个请求最多等待 15 秒，超时后释放加载位置，点击页头刷新可重试。普通 URL 由浏览器懒加载。自定义卡片可从 `@oevery/qysg-source-kit/ui` 导入 `SourceImage`，使用 `<SourceImage image={book.coverUrl} alt={book.name} fallback="暂无封面" />`，由外层容器预留图片尺寸。

自绘列表使用 `useBrowse(options)` 时，默认按 `bookUrl` 判断分页是否有新内容。如果同一系列包含多篇投稿，可用 `useBrowse(options, item => item.workId)` 按投稿 ID 分页，再在展示时合并同系列作品。若加载时过滤了部分投稿，可通过 `skippedKeys` 返回被过滤的投稿 ID，让分页器识别整页被过滤的情况。

在 `tsconfig.json` 设置 `jsx: "react-jsx"`、`jsxImportSource: "preact"` 并包含 `src/**/*.tsx`。随包手册的 `references/pages.md` 提供完整动作和半屏示例，`references/browse.md` 介绍多选、动态榜单、分页与作者作品。

## 作者手册

随包的 `skills/qysg-source-authoring/SKILL.md` 按任务索引 `references/` 下的手册。使用安装版本对应的示例。在线阅读可从[仓库开发版索引](https://github.com/oevery/qysg/blob/main/skills/qysg-source-authoring/SKILL.md)进入。已有项目升级见[迁移指南](MIGRATION.md)。

## 安装 Agent Skill

在消费项目根目录导入与已安装 SDK 配套的 Skill 和手册。

```sh
npx skills add ./node_modules/@oevery/qysg-source-kit/skills/qysg-source-authoring
```
