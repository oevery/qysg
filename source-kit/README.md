# @oevery/qysg-source-kit

使用 TypeScript 编写轻悦时光书源。包入口提供 `defineSource`、解析函数与共享类型，`/testing` 提供离线回放工具，`qysg` 命令负责生成骨架、验证和构建。

## 安装与配置

使用 Node.js 24，在自己的 ESM 项目中运行 `pnpm add @oevery/qysg-source-kit`。完整的 `qysg.config.ts`、验证工具版本和 TypeScript 配置见[作者入门](https://github.com/oevery/qysg/blob/main/skills/qysg-source-authoring/references/getting-started.md#安装与配置)。

需要让项目中的 Agent 使用书源开发 Skill 时，从已安装的包导入与库版本配套的 Skill 和手册。在消费项目根目录运行：

```sh
npx skills add ./node_modules/@oevery/qysg-source-kit/skills/qysg-source-authoring
```

也可以直接从 GitHub 仓库安装：

```sh
npx skills add oevery/qysg --skill qysg-source-authoring
```

## 编写一个书源

项目通过 `export default defineConfig({ baseUrl, sourceDefaults })` 配置部署地址和共用元数据。书源用 `defineSource({ id, name, url, operations })` 定义，每个操作通过 `(ctx, input)` 获取上下文和具名输入。[生成骨架与最小正文实现](https://github.com/oevery/qysg/blob/main/skills/qysg-source-authoring/references/getting-started.md#编写一个书源)

已有项目升级时，按[迁移指南](MIGRATION.md)调整配置、源操作和命令。

## 构建与离线验证

使用 `pnpm exec qysg source replay <场景文件>` 离线重放单个场景。运行 `pnpm exec qysg source verify <id>` 检查类型、书源测试、默认场景和生成 HTML 的 App 出口。`pnpm exec qysg build` 生成 HTML 和订阅 JSON。[单场景回放与验证](https://github.com/oevery/qysg/blob/main/skills/qysg-source-authoring/references/offline-verification.md)
