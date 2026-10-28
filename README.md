# qysg

用 TypeScript 维护轻悦时光书源，构建供 App 加载的独立 HTML 和 JSON 导入索引。

## 开发入口

开发环境为 Node.js 24、pnpm 11.4.0；在仓库根目录安装锁文件声明的依赖后运行命令。以下检查使用已有离线材料，不重新采样站点：

```sh
pnpm --silent source help
pnpm --silent source verify fqsk
```

`verify` 汇总类型检查、目标源测试、场景回放和隔离构建/App 契约检查；全部适用检查通过才返回 `passed` 和退出码 0，不替换默认 `dist/`。离线通过不证明站点当前可用或 App 实机验收完成。

| 任务 | 从这里开始 |
| --- | --- |
| 新增或修复书源 | [书源教程](guide.md)：准备样本、生成、实现、回放、验证和构建 |
| 采集真实网页响应与页面观察 | [采样指南](docs/guides/sampling.md)：可选 Playwright MCP 与人工认证交接 |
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
