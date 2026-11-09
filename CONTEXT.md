# qysg 项目导航

qysg 把 TypeScript 书源打包为供轻悦时光 App 加载的 HTML，以及用于导入的 JSON 索引。「书源」包含站点元数据和解析函数；「桥接」把 JS 调用交给 App 原生层；「fixture」是离线测试材料，可包含响应文件、请求场景和独立预期，不只是网页快照。

## 实现入口

| 内容 | 归属 |
| --- | --- |
| 现有书源 | `src/sources/`：alicesw、69xku、po18x、fqsk |
| 共享纯类型 | [src/types/index.ts](src/types/index.ts)：模型、源定义/操作、运行上下文与服务、HTTP、DOM 查询和错误码；不依赖实现 |
| 书源作者入口与纯定义工厂 | [src/source-kit/index.ts](src/source-kit/index.ts)、[src/source-kit/source-definition.ts](src/source-kit/source-definition.ts) |
| 调用级请求检查、错误与 HTTP 策略 | [src/source-kit/runtime.ts](src/source-kit/runtime.ts)、[src/source-kit/errors.ts](src/source-kit/errors.ts)、[src/source-kit/http.ts](src/source-kit/http.ts) |
| App 函数类型、名称与协议 | [src/app/protocol.ts](src/app/protocol.ts) |
| App 注册、序列化、就绪与协议兜底 | [src/app/install.ts](src/app/install.ts) |
| 原生桥接、HTTP 实现、缓存、Cookie | [src/app/bridge.ts](src/app/bridge.ts)，服务通过上下文传给源，不注册旧全局服务 |
| DOM、URL、编码工具 | [src/source-kit/html.ts](src/source-kit/html.ts)、[src/source-kit/url.ts](src/source-kit/url.ts)、[src/source-kit/encoding.ts](src/source-kit/encoding.ts) |
| 领域解析与组合 | [books.ts](src/source-kit/parsing/books.ts)：模型默认值、书单映射与发现分组；[chapters.ts](src/source-kit/parsing/chapters.ts)：目录提取与分页；[content.ts](src/source-kit/parsing/content.ts)：正文提取与清理 |
| 平台 SDK 命名参数与安全错误 | [src/app/native.ts](src/app/native.ts)：浏览器接口及原生调用边界，旧桥接入口保留兼容约定 |
| 本地执行与请求回放 | [src/node/run.ts](src/node/run.ts)：独立 DOM、请求匹配、预算、取消及摘要；App 和 Node 均调用 source-kit/runtime |
| 初始样本与录制 | [src/node/samples.ts](src/node/samples.ts)：导入、失败候选和场景文件；[src/node/record.ts](src/node/record.ts) 从操作输入录制 |
| Agent 材料与独立预期 | [src/node/evidence.ts](src/node/evidence.ts)：统一清单导入、fixture 冻结与正文预期核对；[流程说明](docs/guides/fixtures.md#agent-材料清单与-fixture-冻结) |
| 开发命令入口 | [scripts/source.ts](scripts/source.ts)、[src/node/cli.ts](src/node/cli.ts)：帮助、非交互生成/预览、导入、运行/回放、录制及验证汇总 |
| 验证编排 | [src/node/verify.ts](src/node/verify.ts)：调用现有类型检查、源测试、运行与构建服务，核对 App 装配出口；实际任务证据见 [authoring-cli](.rsp/archives/source-devloop/2026-10-31_authoring-cli.md) |
| 新源生成与网页录制服务 | [src/node/new.ts](src/node/new.ts)、[src/node/record.ts](src/node/record.ts)；`scripts/new.ts`、`scripts/record.ts` 为薄入口 |
| 构建命令、候选校验与输出切换 | [scripts/build.ts](scripts/build.ts)、[src/node/build.ts](src/node/build.ts)；HTML 使用 [src/node/templates/html.ejs](src/node/templates/html.ejs)，JSON 由构建服务直接序列化 |
| 工具路径与内部导入 | [src/node/paths.ts](src/node/paths.ts) 定位输入；[package.json](package.json) 的唯一 `#src/*` 映射供 TS、tsx、Vitest、esbuild 使用 |
| 部署 URL、构建时区、默认元数据 | [qysg.config.ts](qysg.config.ts) |
| 测试与场景 | `tests/sources/*.test.ts`、[正式实录与独立事实检查](tests/sources/recorded.ts)、[显式旧样本适配](tests/sources/scenarios.ts)；[默认真实 fixture 范围](docs/guides/fixtures.md#正式真实-fixture-与默认回归)、[正式 HTML 入口测试](tests/app/entry.test.ts)、[构建故障测试](tests/node/build.test.ts)、[操作回归](tests/node/run.test.ts)、[样本保护](tests/node/samples.test.ts)、[真实命令进程](tests/node/operation-cli.test.ts) |

## 知识与工作入口

- [RSP 架构模型](.rsp/architecture.json)：从项目概览进入模块依赖、开发验证、构建交付及 App／Node／平台就绪运行场景；[阅读说明与时序图](docs/architecture.md)区分调用、返回和事件回调。
- [README](README.md)：项目用途、开发起点与任务入口。
- [AGENTS.md](AGENTS.md)：操作规则、验证与授权边界、固定版本的 RSP Entry。
- [项目设计](.rsp/specs/design.md)：当前架构与需要保留的契约。
- [书源教程](guide.md)：准备样本、生成骨架、实现、回放、验证和构建的开发主线。
- [Playwright MCP 采样](docs/guides/sampling.md)：可选宿主工具的连接、响应导出和人工认证交接。
- [样本证据与正式回归](docs/guides/fixtures.md)：材料格式、冻结步骤、严格证据核对与默认覆盖入口。
- [三源真实验收与默认回归](.rsp/archives/2026-10-31_source-live-acceptance.md)：三源五操作实录及 fqsk 两个真实章节的正式 fixture、独立预期和采样限制；人工实际验收确认见开发闭环 Group 归档。
- [App 规则参考](docs/reference/app/书源规则说明.md)：固定入口只保留当前采用的一套上游资料，不等于已核实的最新版；版本、build、日期和摘要由同目录[提取记录](docs/reference/app/提取记录.json)标明，原始文本和参考 JS 一并保留，旧版通过 Git 追溯。
- [App 能力边界](.rsp/specs/design.md#app-能力边界)：项目当前支持范围与扩展前须核实的契约，不将上游全部能力当作实现承诺。
- `.rsp/changes/`：开放工作由固定版本 CLI 的 `status` 查询；已完成开发闭环与人工验收确认见 [source-devloop 归档](.rsp/archives/source-devloop/2026-10-31_brief.md)，当前契约见 [项目设计](.rsp/specs/design.md)。

参考资料说明 App 文档中的能力；仓库实现与测试说明当前覆盖范围。两者冲突时保留差异并核实，不把参考示例直接当作本项目已实现的契约。
