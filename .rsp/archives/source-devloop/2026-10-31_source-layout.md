---
kind: refactor
summary: 按执行环境归位源码、模板和命令，统一内部导入并保护实际构建输入。
---

# Change: source-devloop/source-layout

## Proposal
让目录表达共享能力、App、Node 工具和站点源的职责，统一内部导入和路径定位；保持源身份、App 协议、fixture 字节和产物结构。

## Spec
### MODIFIED
- Requirement: 源码按执行环境归属，模板随 Node 构建工具，scripts 仅作命令入口；测试按职责归类，fixture 不改字节。
- Requirement: 跨目录使用唯一 package.json#imports 的 #src/*，模块内相对导入，不另配 paths/alias 或兼容转发目录；类型、tsx、Vitest、esbuild 使用同一映射。
- Requirement: 共享能力不依赖 App、Node 或站点，源不直接调用原生桥接或 Node 工具；迁移期 legacy 例外随源迁移移除，不形成永久豁免。
- Requirement: build/new/record 入口和语义保留，生成/模板/fixture 定位正确；输出保护覆盖嵌套目录、外部链接及实际编译输入，禁止覆盖源码。

## Design
初次按 core/app/node/sources 归位，将生成、构建、录制服务从 scripts 分离，并用 Node paths 统一定位。后续 [source-authoring](../authoring-experience/2026-10-30_source-authoring.md) 将 core 演进为 types/source-kit 及明确作者入口；旧目录不是当前架构约束，现行分工见 [design](../../specs/design.md#structure)。

ESLint 约束静态依赖；构建前检查受保护目录真实路径，编译后依据 esbuild metafile 再检查实际输入，覆盖只链接单个依赖文件的情形，不依赖猜测目录名保护源码。

## Tasks
- [x] 归位源码、模板、服务和测试，统一映射与路径定位。
- [x] 建立分层约束，补齐真实输入路径保护和命令回归。
- [x] 同步项目设计、导航、操作规则及开发指南。

## Verify
### Required
- [x] 双类型、lint、全量回归及四条工具链通过；违规导入被拒绝，生成/录制在隔离环境验证。
- [x] 四源实际 HTML/JSON 身份、字段和公开入口保持；bundle 无 Node/测试依赖或未解析别名。
- [x] 嵌套源码目录本身/父/子路径及单个外部编译依赖均不能成为输出；拒绝后源码、旧产物和原 fixture 不变。

### 关键验收证据
仅保护根目录曾漏过外链 src/core：真实构建能成功退出却覆盖源文件。目录及单文件链接回归现先确认正常构建，再确认危险输出被拒绝、输入与旧输出摘要不变。相关入口见 [构建测试](../../../source-kit/tests/node/build.test.ts) 和 [命令测试](../../../sources/tests/node/commands.test.ts)。

历史审查的旧代码链接已固定到其声明的 Git 版本，原结论未改；本地 Git 对象存在不等于远程 HTTP 可达。当前结构的组合验收见 [Group](2026-10-31_brief.md#验收依据)。

### Limits
静态导入规则不是完整依赖图或运行时沙箱。原迁移中的 legacy 已由 operation-replay 移除；后续明确作者入口不受原“无聚合入口”的阶段性安排误限。

## Blockers
None
