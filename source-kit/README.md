# @oevery/qysg-source-kit

用 TypeScript 定义轻悦时光书源，使用 `qysg` 生成骨架、回放响应并构建可导入的 HTML 和 JSON 订阅。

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

运行 `pnpm exec qysg build`，在 `dist/html/demo.html` 查看书源页面，在 `dist/json/` 查看单源和合集订阅。构建会替换整个输出目录。

要从空项目验证完整链路，按随包手册 `skills/qysg-source-authoring/references/getting-started.md` 的「跑通离线示例」复制测试与响应，运行回放和 `pnpm exec qysg source verify demo`。回放正文应为「第一章」。

## 公共入口

| 任务 | 导入路径 | 常用 API |
| --- | --- | --- |
| 定义书源、请求与解析 | `@oevery/qysg-source-kit` | `defineSource`、`readContent`、`cleanText` |
| 原生展示与设置 | `@oevery/qysg-source-kit` | `action`、`bookIntro`、`chapterTag`、`openSettings` |
| Preact 页面 | `@oevery/qysg-source-kit/ui` | `BrowsePage`、`CommunityPage`、`SettingsPage`、`useSource` |
| Vite 开发 | `@oevery/qysg-source-kit/vite` | `qysg()`、`previewSources(root)` |
| 离线测试 | `@oevery/qysg-source-kit/testing` | `createRuntime`、`runSource` |

## 浏览页与独立页面

需要自定义界面时安装 `pnpm add preact@10`。主源通过 `pages: { browse: './browse.tsx' }` 声明模块，在动作中调用 `await ctx.page.open('browse', { title: '找书' })`。页面默认导出 Preact 组件。下面是 `src/browse.tsx` 的最小示例。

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

在 `tsconfig.json` 设置 `jsx: "react-jsx"`、`jsxImportSource: "preact"` 并包含 `src/**/*.tsx`。随包手册的 `references/pages.md` 提供完整动作和半屏示例，`references/browse.md` 介绍多选、动态榜单、分页与作者作品。

## 作者手册

随包的 `skills/qysg-source-authoring/SKILL.md` 按任务索引 `references/` 下的手册。使用安装版本对应的示例。在线阅读可从[仓库开发版索引](https://github.com/oevery/qysg/blob/main/skills/qysg-source-authoring/SKILL.md)进入。已有项目升级见[迁移指南](MIGRATION.md)。

## 安装 Agent Skill

在消费项目根目录导入与已安装 SDK 配套的 Skill 和手册。

```sh
npx skills add ./node_modules/@oevery/qysg-source-kit/skills/qysg-source-authoring
```

维护仓库时也可以从 GitHub 安装 `main` 上的开发版 Skill。

```sh
npx skills add oevery/qysg --skill qysg-source-authoring
```
