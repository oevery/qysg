# @oevery/qysg-source-kit

使用 TypeScript 编写轻悦时光书源。用 `qysg` 命令生成骨架、验证和构建。按任务选择公开入口。

| 任务 | 导入路径 | 常用 API |
| --- | --- | --- |
| 定义书源、请求与解析 | `@oevery/qysg-source-kit` | `defineSource`、`readContent`、`cleanText` |
| 展示与交互 | `@oevery/qysg-source-kit/ui` | `bookIntro`、`page`、`tabs`、`communityPage`、`openSettings` |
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
