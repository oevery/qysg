# qysg

轻悦时光书源

**本仓库目的旨在工程化创建书源，提供一种标准化的书源创建方式，优化书源的创建体验**

[书源编写简单教程](./guide.md)

[App 内置书源规则（2.2.1023）](./docs/reference/qysg-2.2.1023/书源规则说明.md) · [规则兼容性审查](./docs/reviews/qysg-2.2.1023.md)

开发环境使用 Node.js 24、pnpm 11.4.0。书源在 `src/sources/`，共享核心、App 适配和 Node 工具分别归 `src/core/`、`src/app/`、`src/node/`；HTML 模板随工具放在 `src/node/templates/`。详细入口见 [项目导航](./CONTEXT.md)。

`pnpm --silent source help` 查看 JSON 命令帮助；`source new <id> --name <名称> --url <网址> --preview` 可非交互预览，移除 --preview 写入骨架。`source import <HTML文件>` 导入初始候选，`source run ... --scenario ...` 离线回放，`source verify <id>` 汇总现有类型检查、源测试、场景和隔离构建/App 契约检查，缺必要证据时非零退出。完整流程见 [教程](./guide.md)。

原有 `pnpm new <id>`、`pnpm test`、`pnpm typecheck:runtime`、`pnpm typecheck:tools`、`pnpm build` 继续可用。`pnpm record <id>` 会联网执行源操作并新建记录，按需授权执行；构建输出仍为 `dist/html/`、`dist/json/`，verify 不替换默认产物。

Agent 可自选工具采样，再用 `source import <清单> --format evidence` 离线导入，`source fixture <候选sample.json> --name <场景名>` 冻结资料（加 --preview 仅预览）；`source verify <id> --scenario <场景> --require-evidence` 明确要求真实证据。首期贯通正文独立预期，登录交接及人工真机验收边界见 [材料流程](guide.md#agent-材料清单与-fixture-冻结)。

## 书源

书源合集: <https://qysg.pages.dev/json/all.json>

- [爱丽丝书屋](https://www.alicesw.com): <https://qysg.pages.dev/json/alicesw.json>
- [69库](https://www.69xku.com): <https://qysg.pages.dev/json/69xku.json>
- [PO18脸红心跳](https://wap.po18x.vip): <https://qysg.pages.dev/json/po18x.json>
- [疯情书库](https://aabook.xyz): <https://qysg.pages.dev/json/fqsk.json>
