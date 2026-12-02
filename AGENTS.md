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

本仓库维护 `@oevery/qysg-source-kit` 和消费它的四个示例书源。模块归属见 [CONTEXT.md](CONTEXT.md)，项目文档使用简体中文，保留 RSP 标题和技术标识。

## 开发与验证

在根目录使用 Node.js 24、pnpm 11.4.0 和现有锁文件。库内使用相对导入，书源从公共包名导入，测试可使用 `/testing`。新增书源用 `pnpm new <id>`，非交互生成及站点维护步骤见[示例说明](sources/README.md#维护示例)。

| 修改范围 | 检查 |
| --- | --- |
| 单个书源 | `pnpm exec vitest run sources/tests/sources/<id>.test.ts`。新源、整站改版或核对完整出口时再运行 `pnpm --silent source verify <id>` |
| 公共能力或跨源行为 | `pnpm test`。`pnpm typecheck:runtime` 严格检查运行时、源和定义契约，`pnpm typecheck:tools` 检查 Node 工具及相应测试 |
| 桥接、注册、模板或构建 | 另运行 `pnpm build`，核对源数量、HTML 与 JSON。使用专用输出目录，生成产物不手改、不默认提交 |
| TS/JS 文件 | `pnpm exec eslint <paths>`，全量检查用 `pnpm lint`，修复仅限相关文件 |

保留必需的 fixture、种子与用例，缺失时应失败。测试桥接要执行实际封装，仅替代 `callHandler` 等外部边界。报告通过、失败、跳过数量及覆盖缺口，分别注明离线、在线与 App 实机验收结果。

## 采样与交付

- 优先用已有材料复现。按任务授权[补采响应](docs/guides/sampling.md)，原始材料保存在忽略目录 `sources/tests/fixtures/imports/`。需要新回归时才[固定 fixture](docs/guides/fixtures.md)，预期来自独立观察，正式材料先脱敏。
- `source import` 和场景回放默认离线。联网执行须显式 `--network`，`pnpm record <id>` 本身即为联网入口，按站点和操作取得授权后使用。录制和导入保留历史材料，候选不默认提交。
- 新增原生能力前核对[上游参考](docs/reference/app/书源规则说明.md)的 handler、参数次序和序列化，保留[现有 App 契约](.rsp/specs/design.md#app-能力边界)。构建、提交、推送、发布和部署分别授权。
- RSP 项目定制写入本文件或 Specs。普通任务完成后 Change 保持开放，归档遵循配置和明确授权。
