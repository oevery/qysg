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
| 样本导入与源操作录制 | [src/node/samples.ts](src/node/samples.ts)：导入、失败候选和场景文件；[src/node/record.ts](src/node/record.ts) 从操作输入录制 |
| Agent 材料与独立预期 | [src/node/evidence.ts](src/node/evidence.ts)：统一清单导入、fixture 冻结与正文预期核对；[流程说明](docs/guides/fixtures.md#agent-材料清单与-fixture-冻结) |
| 开发命令入口 | [scripts/source.ts](scripts/source.ts)、[src/node/cli.ts](src/node/cli.ts)：帮助、非交互生成/预览、导入、运行/回放、录制及验证汇总 |
| 验证编排 | [src/node/verify.ts](src/node/verify.ts)：组合类型检查、源测试、回放和隔离构建，核对实际 HTML 的 App 出口 |
| 新源骨架 | [src/node/new.ts](src/node/new.ts)，命令入口为 `scripts/new.ts` |
| 构建命令、候选校验与输出切换 | [scripts/build.ts](scripts/build.ts)、[src/node/build.ts](src/node/build.ts)；HTML 使用 [src/node/templates/html.ejs](src/node/templates/html.ejs)，JSON 由构建服务直接序列化 |
| 工具路径与内部导入 | [src/node/paths.ts](src/node/paths.ts) 定位输入；[package.json](package.json) 的唯一 `#src/*` 映射供 TS、tsx、Vitest、esbuild 使用 |
| 部署 URL、构建时区、默认元数据 | [qysg.config.ts](qysg.config.ts) |
| 测试与场景 | `tests/sources/*.test.ts`、[正式实录与独立事实检查](tests/sources/recorded.ts)、[显式旧样本适配](tests/sources/scenarios.ts)；[默认真实 fixture 范围](docs/guides/fixtures.md#正式真实-fixture-与默认回归)、[正式 HTML 入口测试](tests/app/entry.test.ts)、[构建故障测试](tests/node/build.test.ts)、[操作回归](tests/node/run.test.ts)、[样本保护](tests/node/samples.test.ts)、[真实命令进程](tests/node/operation-cli.test.ts) |

## 知识与工作入口

- **维护书源**：[书源教程](guide.md)覆盖新站、增量和修复。材料不足时查[浏览器采样](docs/guides/sampling.md)，需要保留新回归时查[fixture 与独立预期](docs/guides/fixtures.md)。
- **查看架构**：[RSP 模型](.rsp/architecture.json)展示模块关系和运行场景，[架构图说明](docs/architecture.md)解释 App 调用、Node 回放和平台就绪的时序。
- **查阅契约**：[项目设计](.rsp/specs/design.md)记录仓库支持范围。[上游规则](docs/reference/app/书源规则说明.md)的版本和摘要见[提取记录](docs/reference/app/提取记录.json)，扩展原生能力前先核对 [App 能力边界](.rsp/specs/design.md#app-能力边界)。
- **跟进工作**：[AGENTS.md](AGENTS.md)说明授权、检查和固定版本的 RSP 入口。开放工作用 `status` 查询，历史开发闭环和实录范围见[开发闭环归档](.rsp/archives/source-devloop/2026-10-31_brief.md)与[实录验收](.rsp/archives/2026-10-31_source-live-acceptance.md)。
