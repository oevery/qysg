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

本仓库工程化维护轻悦时光书源；领域导航见 [CONTEXT.md](CONTEXT.md)，稳定边界见 [.rsp/specs/design.md](.rsp/specs/design.md)。项目自有文档默认使用简体中文，保留 RSP 规范标题与技术标识。

## 开发与验证

- 在仓库根目录使用 Node.js 24 和 `package.json` 固定的 pnpm 11.4.0。沿用现有依赖和锁文件。`pnpm typecheck:runtime` 对 types、source-kit、app、全部四源与定义接口回归执行 strict 检查；`pnpm typecheck:tools` 检查 Node 服务、薄命令及其测试，沿用基础非 strict 配置。两者不代表所有运行时测试均已完成类型检查，构建也不能替代类型检查。
- 新增书源使用 `pnpm new <id>`；实现位于 `src/sources/<id>.ts`，共享纯契约由 `src/types/` 管理，作者能力入口为 `src/source-kit/index.ts`，App 注册由 `src/app/install.ts` 显式执行。源和生成器均使用 operations 与显式上下文，骨架中的 implementation.todo 必须在完成解析后移除。优先复用 source-kit 的解析、HTML、URL、编码与 runtime，不安装全局 HTTP/缓存/DOM mock。
- 非交互生成使用 `pnpm --silent source new <id> --name <名称> --url <网址>`，可加 `--preview` 检查骨架而不写盘；已有文件拒绝覆盖。完整命令见 `pnpm --silent source help`，开发顺序见[教程](guide.md)。生成骨架和 JSON 入口可用不等于书源实现完成。
- 跨目录导入统一使用 `package.json#imports` 的 `#src/*`，模块内使用相对路径；不配置第二套 paths/alias。仅 source-kit 的显式作者入口和 types 的纯类型入口使用 `index.ts`，不逐目录增设聚合入口；source-kit 内部不回引作者入口。types 不依赖实现；source-kit 不依赖 App/Node/站点；App 不依赖 Node 工具；书源不直接导入 App 适配或 Node 工具。ESLint 约束静态导入及核心全局使用，不代替完整依赖图或运行时沙箱。
- `src/node/` 拥有构建、生成、录制服务，HTML 模板在 `src/node/templates/`；`scripts/` 仅作命令入口。路径由 `src/node/paths.ts` 统一定位。
- 书源解析修改先运行 `pnpm exec vitest run tests/sources/<id>.test.ts`；公共工具或跨源修改运行 `pnpm test`。App 边界和命令回归分别在 `tests/app/`、`tests/node/`。必需 fixture 缺失时应失败，不减少用例或静默跳过；测试所需种子也不能因缺失而免除检查。报告通过、失败、跳过数量及覆盖缺口。
- 对改动的 TS/JS 文件运行 `pnpm exec eslint <paths>`；项目全量检查为 `pnpm lint`。不对无关文件执行自动修复。
- 涉及构建、模板、桥接或注册时运行 `pnpm build`，并核对预期书源数量、HTML 与 JSON。构建会整目录替换输出，`--outdir` 同样只用于专用输出目录；保护和恢复边界见[构建契约](.rsp/specs/design.md#构建与输出)。生成产物不手改、不默认提交。
- `pnpm --silent source verify <id>` 汇总类型检查、目标源测试、场景回放和隔离构建/App 契约检查；缺测试、缺场景、空测试或跳过必要检查均非通过。verify 不替换默认 `dist/`、不刷新 fixture；源与测试须遵守离线约定。预算、退出码与证据范围见[验证说明](guide.md#验证与-ai-使用顺序)，不把离线通过当作站点/设备验收。
- 现有测试以本地 HTML 和原生/HTTP mock 为边界。桥接变更测试实际封装，仅替代原生 `callHandler` 等外部边界；不得用全量桥接 mock 证明桥接实现正确。在线网站和 App WebView 验收单独说明。

## 采样与联网

- 项目级 Playwright MCP 配置在 `.codex/config.toml`，由 Agent 宿主启动并使用本机 Chrome 独立会话；连接、响应导出和人工认证交接见[采样指南](docs/guides/sampling.md)。配置存在不代表当前会话已经连接。
- 按任务授权采样，响应与观察保存到已忽略的 `tests/fixtures/imports/`，再走[evidence 导入与冻结](docs/guides/fixtures.md)。请求列表不等于响应正文，页面快照不冒充 HTTP 响应；先保存独立观察，再运行源，不从解析结果反推预期，凭据不写入正式 fixture。
- `pnpm source import` 导入已有材料、`pnpm source run ... --scenario ...` 回放均默认不联网。网络必须显式 `--network`；原有 `pnpm record <id>` 是联网入口，只在任务需要且授权范围内执行，不能因实施授权自动刷新真实站点。录制/导入目录默认忽略，不覆盖历史样本、不默认提交。
- 需要解析 JSON 时使用 `pnpm --silent source ...`；默认摘要不含页面或正文，`--details` 才输出解析结果。预算、取消与诊断按[离线执行与排错](guide.md#离线执行与排错)处理；不将停止等待原生回调称为原生请求已经中止。

## 契约与交付

- App 上游参考固定放在 `docs/reference/app/`，来源版本、日期和摘要保留在提取记录中；项目实际支持范围见[App 能力边界](.rsp/specs/design.md#app-能力边界)。新增原生能力前核对 handler 名称、参数顺序和序列化，未知字段不凭示例猜测。
- 书源元数据、返回字符串和全局函数名属于 App 消费契约；保留项目的桥接封装，不直接以参考 JS 替换。
- `qysg.config.ts` 管理部署 URL 和默认元数据。构建只生成本地产物；提交、推送、发布、部署均需各自授权。
- RSP 受管 Skills 的项目定制写在本文件或 Specs 中，避免下次更新覆盖。使用上方精确版本调用；普通任务完成保持 Change 开放，归档按配置和明确授权执行。
