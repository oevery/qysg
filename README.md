# qysg

用 TypeScript 维护轻悦时光书源，构建供 App 加载的独立 HTML 和 JSON 导入索引。

## 开发入口

在仓库根目录使用 Node.js 24 和 pnpm 11.4.0。已有样本能复现问题时，直接修改目标书源并运行对应测试。例如修复 fqsk：

```sh
pnpm exec vitest run tests/sources/fqsk.test.ts
```

新源、整站改版或需要检查构建后 App 出口时，用 `pnpm --silent source verify <id>` 汇总离线检查。

| 任务 | 从这里开始 |
| --- | --- |
| 新站、增量更新或修复 | [书源教程](guide.md)：按需采样、按需固定 fixture、编写或更新书源、测试 |
| 现有材料不足，需要观察源站 | [Chrome DevTools CLI 采样](docs/guides/sampling.md) |
| 冻结材料、核对真实证据和覆盖范围 | [样本证据与正式回归](docs/guides/fixtures.md) |
| 理解代码边界、查找接口与实现 | [项目导航](CONTEXT.md)定位源码类型和 TSDoc，[稳定设计](.rsp/specs/design.md)说明契约与限制 |
| 由 Agent 修改项目 | [AGENTS.md](AGENTS.md)：操作、验证与授权规则 |

原有 `pnpm new <id>`、`pnpm test`、两套 `pnpm typecheck:*` 和 `pnpm build` 入口保留。`pnpm record <id>` 会联网，须按站点和操作授权；构建、提交、推送、发布和部署是不同动作，不由检查通过自动触发。

App 契约参考统一放在 [reference/app](docs/reference/app/书源规则说明.md)，当前采用 2.2.1023（build 258）的内置说明，不宣称是最新版本。来源、提取日期和摘要见同目录[提取记录](docs/reference/app/提取记录.json)，项目实际支持范围见[能力边界](.rsp/specs/design.md#app-能力边界)。

## 书源

书源合集: <https://qysg.pages.dev/json/all.json>

- [爱丽丝书屋](https://www.alicesw.com): <https://qysg.pages.dev/json/alicesw.json>
- [69库](https://www.69xku.com): <https://qysg.pages.dev/json/69xku.json>
- [PO18脸红心跳](https://wap.po18x.vip): <https://qysg.pages.dev/json/po18x.json>
- [疯情书库](https://aabook.xyz): <https://qysg.pages.dev/json/fqsk.json>
