# qysg 项目导航

书源由站点元数据和一组 `operations` 组成。`source-kit` 在 App 和 Node 中执行同一份定义。App 适配把结果转成原生协议所需的返回值，Node 运行器可以用 fixture 中的响应离线重现请求。`sources` 是这个库的一个消费项目，其站点规则、部署地址和样本均归该工作区。

## 实现入口

| 要查的问题 | 入口 |
| --- | --- |
| 作者能导入哪些函数、类型和测试工具？ | [作者 API](source-kit/src/index.ts) · [源定义与操作类型](source-kit/src/types/source.ts) · [原生展示](source-kit/src/presentation/actions.ts) · [Preact 页面](source-kit/src/ui/index.ts) · [测试 API](source-kit/src/testing.ts) |
| 一次操作如何请求、解析并处理失败？ | [运行时](source-kit/src/core/runtime.ts) · [HTML 查询](source-kit/src/core/html.ts) · [书单、目录和正文解析](source-kit/src/core/parsing/) |
| 如何复用状态、合并取票和限制并发？ | [状态与并发](skills/qysg-source-authoring/references/state.md) · [Store](source-kit/src/core/store.ts) · [回调预算](source-kit/src/app/feedback.ts) |
| 哪些函数会注册到 App？如何调用原生？ | [安装器](source-kit/src/app/install.ts) · [协议](source-kit/src/app/protocol.ts) · [展示格式](source-kit/src/app/output.ts) · [桥接](source-kit/src/app/bridge.ts) |
| CLI 如何配置、生成、回放、验证和构建？ | [项目配置](sources/qysg.config.ts) · [配置加载](source-kit/src/node/config.ts) · [命令分派](source-kit/src/node/main.ts) · [Vite 编译](source-kit/src/vite/compile.ts) · [构建模板](source-kit/templates/) |
| 页面怎样注册、预览和热更新？ | [页面清单](source-kit/src/vite/pages.ts) · [开发服务](playground/vite.config.ts) · [模拟器](playground/preview.html) · [离线响应](playground/offline.js) |
| 在哪里改某个站点或部署地址？ | [书源开发 Skill](skills/qysg-source-authoring/SKILL.md) · [示例源](sources/src/) · [项目配置](sources/qysg.config.ts) · [示例测试与 fixture](sources/tests/) |

[项目设计](.rsp/specs/design.md)界定 App 能力。按问题查阅[运行时与失败语义](.rsp/specs/runtime.md)、[展示与页面](.rsp/specs/ui.md)或[验证与构建](.rsp/specs/tooling.md)。查组件依赖可读 [RSP 架构模型](.rsp/architecture.json)，追踪 App 调用、Node 回放或平台就绪事件可读[交互图](docs/architecture.md)。
