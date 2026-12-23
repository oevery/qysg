# qysg

`@oevery/qysg-source-kit` 是轻悦时光的 TypeScript 书源开发库。作者用 `defineSource` 实现搜索、详情、目录或正文操作，库提供请求上下文、HTML 解析、展示组件和 App 桥接。`qysg build` 将书源打包为 App 可加载的 HTML，并生成可导入的 JSON 订阅。

[编写第一个书源](source-kit/README.md) · [示例与订阅](sources/README.md) · [离线示例](skills/qysg-source-authoring/references/getting-started.md#跑通离线示例) · [开发页面](skills/qysg-source-authoring/references/pages.md) · [安装 Agent Skill](source-kit/README.md#安装-agent-skill)

## 仓库结构

| 路径 | 用途 |
| --- | --- |
| [source-kit/](source-kit/README.md) | 可独立分发的 SDK、CLI 和构建模板 |
| [sources/](sources/README.md) | 使用公共 API 的四个站点、测试与样本 |
| [playground/](docs/guides/playground.md) | 调试主源动作、页面和离线响应 |
| [skills/qysg-source-authoring/](skills/qysg-source-authoring/SKILL.md) | 书源开发 Skill 与作者手册的维护入口，打包时随 SDK 分发 |

## 开发本仓库

使用 Node.js 24 和 pnpm 11.4.0，在仓库根目录运行：

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
```

`pnpm check` 与 CI 共用，依次运行 ESLint、两项严格类型检查和离线测试。根 `tsconfig.json` 为编辑器关联运行时和工具项目，完整类型检查运行 `pnpm typecheck`。开发时可单跑 `pnpm lint` 或 `pnpm test`。

`pnpm build` 生成 `dist/index.html`、`dist/html/` 和 `dist/json/all.json`。单独编译 SDK 用 `pnpm build:kit`。

### 调试页面

运行 `pnpm dev` 选择书源和动作。修改页面或桥接后，用 `pnpm test:browser` 在本机 Chrome 复查。操作步骤与实机验证范围见 [Playground 指南](docs/guides/playground.md)。

## 文档导航

- 开发书源时，按[任务索引](skills/qysg-source-authoring/SKILL.md)选手册。维护仓内站点见[示例维护](sources/README.md#维护示例)、[采样](docs/guides/sampling.md)与[回归材料](docs/guides/fixtures.md)。
- 修改 SDK 时，从[模块导航](CONTEXT.md)定位实现，查[设计契约](.rsp/specs/design.md)与[运行时交互](docs/architecture.md)。

## 自动交付

推送 `main` 或手动触发 CI 可检查并部署示例站点。`source-kit@<version>` 标签触发核心包发布。候选包试用、检查与发布步骤见[交付指南](docs/guides/release.md)。
