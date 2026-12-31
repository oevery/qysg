<!-- rsp:begin -->
## RSP Entry

RSP tracks current work, stable specs, and archives under `.rsp/`.

Use supplied or confirmed paths; discover only missing paths or applicable ancestor instructions, without overlapping whole-tree scans:
1. Nearest `AGENTS.md` for project or module instructions.
2. Root `CONTEXT.md` if present, then the relevant nearest `CONTEXT.md` for domain language, relationships, and navigation. If a legacy `CONTEXT-MAP.md` remains, retain its relevant context and use Core's context-migration branch; discovery alone does not authorize migration.
3. Establish the request's scope, authority and existing owner. A clear bounded request selecting one capability with sufficient owner facts loads that project Skill directly from `.agents/skills/`, without a Core or Focus preflight. For tracked work read the selected Change; for grouped work read its sibling Group Brief first. Read only relevant Specs and Decision Records under the configured authoritative path.
4. Load `rsp` at `.agents/skills/rsp/SKILL.md` for unresolved routing or ownership, actual cross-capability coordination, or lifecycle operations. Read `.rsp/focus.d/` only when needed to resolve or recover the owner; marker paths are open-work candidates and optional bounded Markdown is recovery guidance, not authority. An explicit WorkRef or the user's mentioned Change selects first; otherwise use current status and dependency evidence.

Direct capability invocation does not make tracked work untracked. Preserve existing Changes, required tracking prerequisites, Group dependencies, independent review and permission boundaries; missing prerequisites stop dependent work. Skills are the only workflow: hosts may discover them or read them directly, but a missing or unusable required Skill stops dependent work and must be reported as an incomplete installation. Do not use retired Rules or install implicitly.
Do not treat `.rsp/specs/` or `.rsp/changes/` as replacements for nearest `AGENTS.md` or `CONTEXT.md`.

This project pins RSP `4.2.0` in `.rsp/version`. For every CLI operation use `npx -y @oevery/rsp@4.2.0 <command>` (or a verified executable of that exact version). Skill examples use `rsp` as shorthand for this selected invocation. Never substitute `@latest`, a version range, or an unverified global CLI. Package fetching requires authority; if unavailable, report the gap. Only an authorized upgrade uses a deliberately selected target CLI with `update`; it updates the complete managed environment. Notices grant no upgrade authority.
<!-- rsp:end -->

# qysg

本仓库维护 `@oevery/qysg-source-kit` 和消费它的[示例书源](sources/README.md)。模块归属见 [CONTEXT.md](CONTEXT.md)，项目文档使用简体中文，保留 RSP 标题和技术标识。

## 开发与验证

在根目录使用 Node.js 24、pnpm 11.4.0 和现有锁文件。库内使用相对导入。新增、修复或验证仓内书源时，使用 [qysg-source-authoring](skills/qysg-source-authoring/SKILL.md) 选择站点示例、采样方式和单源检查。联网采样、执行和录制均按任务授权的站点与操作进行。

| 修改范围 | 检查 |
| --- | --- |
| 公共能力或跨源行为 | `pnpm check` 与 CI 共用，依次运行 `pnpm lint`、`pnpm typecheck` 和 `pnpm test`。可单跑 `pnpm typecheck:runtime` 检查运行时、源和页面，`pnpm typecheck:tools` 检查 Node 工具、配置及测试 |
| 桥接、注册、模板或构建 | 另运行 `pnpm build`，核对源数量、HTML 与 JSON。使用专用输出目录，生成产物不手改、不默认提交 |
| TS/JS 文件 | `pnpm exec eslint <paths>`，全量检查用 `pnpm lint`，修复仅限相关文件 |

Node 集成测试优先复用现有函数入口验证业务规则，保留参数解析、退出码、信号处理和构建产物等必要的真实 CLI 覆盖。按职责拆分串行启动较多的用例。功能测试超时仅用于防挂起，复用测试进程工具的宽松时限，外层用例和钩子要为串行操作及慢速 CI 留足余量。业务超时按契约验证，性能比较使用独立基准。

保留必需的 fixture、种子与用例，缺失时应失败。测试桥接要执行实际封装，仅替代 `callHandler` 等外部边界。报告通过、失败、跳过数量及覆盖缺口，分别注明离线、在线与 App 实机验收结果。

## App 与交付

- 新增原生能力前，按 [App 导出的书源规则说明](docs/reference/app/书源规则说明.md)核对 handler、参数次序和序列化，并遵守[现有 App 契约](.rsp/specs/design.md#app-能力边界)。构建、提交、推送、发布和部署分别授权。
- RSP 项目定制写入本文件或 Specs。普通任务完成后 Change 保持开放，归档遵循配置和明确授权。
