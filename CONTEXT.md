# qysg 项目导航

qysg 把 TypeScript 书源打包为供轻悦时光 App 加载的 HTML，以及用于导入的 JSON 索引。「书源」包含站点元数据和解析函数；「桥接」把 JS 调用交给 App 原生层；「fixture」是离线解析测试使用的网页快照。

## 实现入口

| 内容 | 归属 |
| --- | --- |
| 现有书源 | `src/sources/`：alicesw、69xku、po18x、fqsk |
| 纯源定义、元数据、内部模型与 App 函数类型 | [src/core/source.ts](src/core/source.ts) |
| 调用级请求检查、错误与页面上下文、HTTP 契约 | [src/core/runtime.ts](src/core/runtime.ts)、[src/core/http.ts](src/core/http.ts) |
| App 注册、序列化、就绪与协议兜底 | [src/app/install.ts](src/app/install.ts) |
| 原生桥接、HTTP 实现、缓存、Cookie | [src/app/bridge.ts](src/app/bridge.ts)，服务通过上下文传给源，不注册旧全局服务 |
| DOM、纯解析、编码工具 | [src/core/html.ts](src/core/html.ts)、[src/core/parsing.ts](src/core/parsing.ts)、[src/core/encoding.ts](src/core/encoding.ts) |
| 本地执行与请求回放 | [src/node/run.ts](src/node/run.ts)：独立 DOM、请求匹配、预算、取消及摘要；App 和 Node 均调用 core/runtime |
| 初始样本与录制 | [src/node/samples.ts](src/node/samples.ts)：导入、失败候选和场景文件；[src/node/record.ts](src/node/record.ts) 从操作输入录制 |
| Agent 材料与独立预期 | [src/node/evidence.ts](src/node/evidence.ts)：统一清单导入、fixture 冻结与正文预期核对；[流程说明](guide.md#agent-材料清单与-fixture-冻结) |
| 开发命令入口 | [scripts/source.ts](scripts/source.ts)、[src/node/cli.ts](src/node/cli.ts)：帮助、非交互生成/预览、导入、运行/回放、录制及验证汇总 |
| 验证编排 | [src/node/verify.ts](src/node/verify.ts)：调用现有类型检查、源测试、运行与构建服务，核对 App 装配出口；实际任务证据见 [authoring-cli](.rsp/changes/source-devloop/authoring-cli.md) |
| 新源生成与网页录制服务 | [src/node/new.ts](src/node/new.ts)、[src/node/record.ts](src/node/record.ts)；`scripts/new.ts`、`scripts/record.ts` 为薄入口 |
| 构建命令、候选校验与输出切换 | [scripts/build.ts](scripts/build.ts)、[src/node/build.ts](src/node/build.ts)；HTML 使用 [src/node/templates/html.ejs](src/node/templates/html.ejs)，JSON 由构建服务直接序列化 |
| 工具路径与内部导入 | [src/node/paths.ts](src/node/paths.ts) 定位输入；[package.json](package.json) 的唯一 `#src/*` 映射供 TS、tsx、Vitest、esbuild 使用 |
| 部署 URL、构建时区、默认元数据 | [qysg.config.ts](qysg.config.ts) |
| 测试与场景 | `tests/sources/*.test.ts`、[正式实录与独立事实检查](tests/sources/recorded.ts)、[显式旧样本适配](tests/sources/scenarios.ts)；[默认真实 fixture 范围](guide.md#正式真实-fixture-与默认回归)、[正式 HTML 入口测试](tests/app/entry.test.ts)、[构建故障测试](tests/node/build.test.ts)、[操作回归](tests/node/run.test.ts)、[样本保护](tests/node/samples.test.ts)、[真实命令进程](tests/node/operation-cli.test.ts) |

## 知识与工作入口

- [AGENTS.md](AGENTS.md)：操作命令、验证与授权边界、固定版本的 RSP Entry。
- [项目设计](.rsp/specs/design.md)：当前架构与需要保留的契约。
- [书源教程](guide.md)：创建书源的操作背景；部分历史描述以实际实现为准。
- [Playwright MCP 采样](guide.md#playwright-mcp-采样)：项目配置在 [.codex/config.toml](.codex/config.toml)，由 Agent 宿主连接 Chrome；采样材料沿现有 evidence 流程导入，登录交接与 App 验收单独记录。
- [三源真实验收与默认回归](.rsp/changes/source-live-acceptance.md)：三源五操作实录及 fqsk 已有真实章节的正式 fixture、独立预期和当前认证/设备缺口；与旧 Group 的人工验收状态分开。
- [App 2.2.1023 规则](docs/reference/qysg-2.2.1023/书源规则说明.md)：版本化参考资料；同目录保留原始文本、参考 JS 与提取记录。
- [兼容性审查](docs/reviews/qysg-2.2.1023.md)：已有缺口、建议和验证范围，不代表这些建议已经实现。
- `.rsp/changes/`：开放工作，使用固定版本 CLI 的 `status` 查询；开发闭环调整见 [source-devloop](.rsp/changes/source-devloop/00-brief.md)，当前迁移边界见 [项目设计](.rsp/specs/design.md)。

参考资料说明 App 文档中的能力；仓库实现与测试说明当前覆盖范围。两者冲突时保留差异并核实，不把参考示例直接当作本项目已实现的契约。
