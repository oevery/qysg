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

[生成骨架与最小正文实现](https://github.com/oevery/qysg/blob/main/skills/qysg-source-authoring/references/getting-started.md#编写一个书源)展示如何创建 `src/demo.ts`、请求页面并返回正文。

## 构建与离线验证

使用 `pnpm exec qysg build` 生成 HTML 和订阅 JSON。见[构建与输出目录](https://github.com/oevery/qysg/blob/main/skills/qysg-source-authoring/references/getting-started.md#构建与离线验证)和[单场景回放与验证](https://github.com/oevery/qysg/blob/main/skills/qysg-source-authoring/references/offline-verification.md)。
