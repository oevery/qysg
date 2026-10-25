---
kind: ops
---

# Change: project-setup

## Proposal
- Outcome: 为 qysg 安装固定版本 RSP，并建立与实际书源开发流程一致的项目指引、导航和设计基线。
- Why: 后续工作需要可发现的项目知识、明确验证边界和可恢复的工作记录。
- Scope: `.agents/skills/`、`.rsp/`、根 `AGENTS.md` 和 `CONTEXT.md`，以及 `guide.md` 的开发环境要求。
- Non-goals: 不修改书源、桥接、构建实现、依赖或既有 README/参考资料；不实施兼容性审查建议。

## Spec
### ADDED
- Requirement: `.rsp/version`、AGENTS Entry 和完整七个核心 Skills 使用同一 RSP 4.0.0 环境。
- Requirement: 项目文档和提交说明默认简体中文；自动委派保持 off，closeout 保持 ask。
- Requirement: 项目知识明确书源定义、原生桥接、构建产物与测试覆盖的责任边界。
- Requirement: 项目开发环境统一使用 Node.js 24，AGENTS、项目设计和书源教程保持一致。

### Acceptance
#### Scenario: 后续智能体进入仓库
- GIVEN 已安装完整 Skills，项目操作入口可读。
- WHEN 按 AGENTS Entry 阅读 CONTEXT、Core 和 project-setup，并使用固定版本 CLI 检查项目。
- THEN 能找到真实实现和命令，识别本次工作及历史兼容性缺口，不把离线验证视为 App 验收。

## Design
- 用已核验的 npm 稳定版本 4.0.0 执行 `init --with-project-setup`；不引入运行时依赖或全局配置。
- 保留 RSP 受管区块和 Skills；操作要求写入 AGENTS 自有区块，导航写入 CONTEXT，架构和契约写入[项目设计](../specs/design.md)。
- 引用现有参考资料与兼容性审查，保留用户先前的 README 修改及未跟踪 docs 内容。
- 本次只建立接入基线，验证采用 RSP 结构/安装检查、文档链接检查及现有离线测试。业务实现不变，不要求在线录制或 App 验收。
- RSP 自身最低要求为 Node.js >=22，但项目依赖要求更高（如 lint-staged 17.0.5 要求 >=22.22.1）。项目开发环境采用已验证的 Node.js 24；本次统一文档，不修改依赖或系统环境。

## Tasks
- [x] 安装并固定 RSP 4.0.0 及七个核心 Skills。
- [x] 配置中文文档和提交默认值，保留委派与归档默认策略。
- [x] 完成 AGENTS、CONTEXT 和项目设计的本仓库适配。
- [x] 修正审查发现的 Node.js 版本范围过宽问题，同步 AGENTS、项目设计和书源教程为 Node.js 24。
- [x] 完成接入检查、文档一致性检查及现有离线测试，记录结果。

## Verify
### Required
- [x] `npx -y @oevery/rsp@4.0.0 doctor --json`：2026-10-25，ok=true、issues=0；固定版本与运行版本均为 4.0.0，完整 Skills 与软件包一致。
- [x] `npx -y @oevery/rsp@4.0.0 check --json`：2026-10-25，1 个 Change，0 errors、0 warnings。
- [x] `npx -y @oevery/rsp@4.0.0 status --json` 与 `config --json`：2026-10-25，唯一 focus 为 project-setup；artifacts/commit 均为 zh-CN，delegation off、closeout ask。
- [x] 文档自检：4 份接入文档的 24 个相对链接均存在，无未填写占位符；入口命令与归属已对照源码。接入新增文件及教程环境要求变更属于本次范围，原有 README 修改和 docs 保留。此项为作者检查，不是独立审查。
- [x] `pnpm test`：2026-10-25，4 个测试文件、20 个测试通过，0 跳过；证明现有 fixture 解析测试基线通过。
- [x] Node.js 文档修正验证（2026-10-25）：当前运行环境为 v24.22.0；AGENTS、项目设计和教程均声明 Node.js 24。对这三份文档及本记录执行 `pnpm exec eslint` 通过，`rsp check --json` 为 0 errors、0 warnings，`git diff --check` 通过。仅文档变更，沿用上项测试证据，未重跑业务测试。

### Optional
- 本次未变更产品实现，不执行在线录制、托管部署或 App 验收；现有测试不覆盖真实原生桥接和网站在线状态。
- 本次 Git 交付按用户要求排除原有 README 和 docs 改动。CONTEXT 和项目设计中指向 docs 的链接在当前工作区有效，但参考资料尚未随本次提交交付，独立检出该提交时这些链接目标不可用。

## Blockers
None
