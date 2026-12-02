---
kind: refactor
summary: 在单仓内独立打包书源开发库，由四源工作区消费公共接口。
---

# Change: source-kit-workspace

## Proposal
将公共书源能力提供给独立项目，并用同仓四个真实书源持续验证。

## Spec
### MODIFIED
- Requirement: `source-kit/` 提供作者 API、App 适配及开发命令，`sources/src/<id>.ts` 包含四个示例。根命令、订阅路径和 App 协议保持兼容。

### Acceptance
#### Scenario: 仓外作者构建自己的书源
- GIVEN 安装了核心包的独立项目
- WHEN 在项目的 `src/` 生成书源、检查类型并构建
- THEN CLI 读取该项目配置、使用包内模板，并生成该项目的 HTML 和 JSON。

## Design
库依赖从包解析，书源、配置、fixture 和产物从消费项目解析。业务代码只导入公共包名，核心包发布内容排除站点及其材料。

## Tasks
- [x] 迁移公共库和私有四源项目，保留根命令与输出。
- [x] 迁移测试、作者指引和架构绑定。

## Verify
### Required
- [x] 两套类型检查、lint 和完整测试通过（257 项通过，0 失败、0 跳过）。默认帮助和订阅 JSON 均优先使用书源作者，缺省时继承项目作者。跨目录 `--project` 构建保留调用目录的原产物。四源分别通过默认离线 verify，根目录构建仍将部署产物写入 `dist/`。
- [x] 93 个受 Git 跟踪的 fixture 与迁移前逐字节一致。
- [x] 仓外 ESM 项目安装 tarball，使用自己的 UA、作者及部署地址，完成生成、严格类型检查、回放、构建和 App 出口检查。
- [x] 库的使用入口与示例维护入口分别可达，RSP 架构与文档绑定有效。

## Blockers
None
