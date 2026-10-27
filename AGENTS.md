<!-- rsp:begin -->
## RSP Entry

RSP tracks current work, stable specs, and archives under `.rsp/`.

Read in order using supplied or confirmed paths; discover only missing paths or applicable ancestor instructions, without overlapping whole-tree scans:
1. Nearest `AGENTS.md` for project or module instructions.
2. Root `CONTEXT.md` if present, then the relevant nearest `CONTEXT.md` for domain language, relationships, and navigation. If a legacy `CONTEXT-MAP.md` remains, retain its relevant context and use Core's context-migration branch; discovery alone does not authorize migration.
3. Use the project `rsp` Skill at `.agents/skills/rsp/SKILL.md`; hosts may load it through Skill discovery or read it directly. Skills are the only workflow: if a required Skill is missing or unusable, stop dependent work and report the incomplete installation. Do not use retired Rules or install implicitly.
4. `.rsp/focus.d/`; marker paths form the open-work candidate set, while optional bounded Markdown content is recovery guidance only. For grouped work read the sibling Group Brief, then the explicitly selected child Change.
5. Only the relevant Specs and Decision Records under the configured authoritative path.

If `.rsp/focus.d/` is empty or has several candidates, use an explicit WorkRef, the user's mentioned Change, or current status/dependency evidence to resolve the default action.
Do not treat `.rsp/specs/` or `.rsp/changes/` as replacements for nearest `AGENTS.md` or `CONTEXT.md`.

This project pins RSP `4.0.0` in `.rsp/version`. For every CLI operation use `npx -y @oevery/rsp@4.0.0 <command>` (or a verified executable of that exact version). Skill examples use `rsp` as shorthand for this selected invocation. Never substitute `@latest`, a version range, or an unverified global CLI. Package fetching requires authority; if unavailable, report the gap. Only an authorized upgrade uses a deliberately selected target CLI with `update`; it updates the complete managed environment. Notices grant no upgrade authority.
<!-- rsp:end -->

# qysg

本仓库工程化维护轻悦时光书源；领域导航见 [CONTEXT.md](CONTEXT.md)，稳定边界见 [.rsp/specs/design.md](.rsp/specs/design.md)。项目自有文档默认使用简体中文，保留 RSP 规范标题与技术标识。

## 开发与验证

- 在仓库根目录使用 Node.js 24 和 `package.json` 固定的 pnpm 11.4.0。沿用现有依赖和锁文件。`pnpm typecheck:runtime` 对 core、app、全部四源与定义接口回归执行 strict 检查；`pnpm typecheck:tools` 检查 Node 服务、薄命令及其测试，沿用基础非 strict 配置。两者不代表所有运行时测试均已完成类型检查，构建也不能替代类型检查。
- 新增书源使用 `pnpm new <id>`；实现位于 `src/sources/<id>.ts`，纯契约由 `src/core/source.ts` 管理，App 注册由 `src/app/install.ts` 显式执行。源和生成器均使用 operations 与显式上下文，骨架中的 implementation.todo 必须在完成解析后移除。优先复用 core 的 html、parsing、encoding 与 runtime，不安装全局 HTTP/缓存/DOM mock。
- 非交互使用 `pnpm --silent source new <id> --name <名称> --url <网址>`，--preview 不写盘；已有文件拒绝覆盖。`source help` 查看完整选项，`source verify <id>` 复用现有类型检查、源测试、场景回放和隔离构建/App 契约检查；缺源测试、缺场景、空测试或跳过均非通过。完整操作顺序与退出码见 guide.md，不把 JSON 入口或离线通过当作站点/设备验收。
- 跨目录导入统一使用 `package.json#imports` 的 `#src/*`，模块内使用相对路径；不配置第二套 paths/alias，不逐目录添加聚合 `index.ts`。core 不依赖 App/Node/站点；App 不依赖 Node 工具；书源不直接导入 App 适配或 Node 工具。ESLint 约束静态导入及核心全局使用，不代替完整依赖图或运行时沙箱。
- `src/node/` 拥有构建、生成、录制服务，HTML 模板在 `src/node/templates/`；`scripts/` 仅作命令入口。路径由 `src/node/paths.ts` 统一定位。
- 项目级 Playwright MCP 配置在 `.codex/config.toml`，由 Agent 宿主启动并使用本机 Chrome 独立会话；按任务授权采样，响应与观察保存到已忽略的 `tests/fixtures/imports/`，再走现有 evidence 导入/冻结。请求列表不等于响应正文，页面快照不冒充 HTTP 响应；先保存独立观察，再运行源，凭据不写入正式 fixture。连接、人工认证交接及验收见 [guide.md](guide.md#playwright-mcp-采样)。
- 书源解析修改先运行 `pnpm exec vitest run tests/sources/<id>.test.ts`；公共工具或跨源修改运行 `pnpm test`。App 边界和命令回归分别在 `tests/app/`、`tests/node/`。缺少种子或 fixture 时测试可能跳过，报告通过、跳过数量及覆盖缺口。
- 对改动的 TS/JS 文件运行 `pnpm exec eslint <paths>`；项目全量检查为 `pnpm lint`。不对无关文件执行自动修复。
- 涉及构建、模板、桥接或注册时运行 `pnpm build`，并核对预期书源数量、HTML 与 JSON。构建先生成并校验完整候选，再替换 `dist/`；单源或校验失败非零退出，切换失败尝试恢复旧目录。`--outdir` 同样整目录替换，只用于专用输出目录。生成产物不手改、不默认提交。
- `pnpm record <id>` 显式授权该命令联网，通过 testSeeds 的操作输入调用同一源逻辑，在 `tests/fixtures/<id>/recordings/` 新建记录或失败候选，不覆盖旧 HTML。只在任务需要且授权范围内执行，不能因实施授权自动刷新真实站点。生成的录制/导入目录默认忽略，不默认提交。
- `pnpm source run <id> <operation> '<JSON数组>' --scenario <文件>` 离线回放，默认不联网；`pnpm source import <HTML文件>` 导入初始候选，不要求源存在。网络须显式 `--network`；录制用 `--record --outdir <目录>`。预算为 `--request-ms`、`--operation-ms`、`--max-pages`，默认 10000/30000/100；SIGINT 产生非成功取消。需要解析 JSON 时用 `pnpm --silent source ...`，`--details` 才输出解析结果，默认摘要不含页面或正文。
- verify 的源回放和 App 异步检查复用上述预算，外部检查工具各限 30 秒；构建与同步代码不承诺抢占。verify 仅在独立临时目录构建并清理，不替换默认 dist，不刷新 fixture；现有源测试须遵守离线约定。
- 现有测试以本地 HTML 和原生/HTTP mock 为边界。桥接变更测试实际封装，仅替代原生 `callHandler` 等外部边界；不得用全量桥接 mock 证明桥接实现正确。在线网站和 App WebView 验收单独说明。

## 契约与交付

- App 规则参考与既有兼容性审查由 [CONTEXT.md](CONTEXT.md) 导航；审查建议不表示实现已补齐。新增原生能力前核对 handler 名称、参数顺序和序列化，未知字段不凭示例猜测。
- 书源元数据、返回字符串和全局函数名属于 App 消费契约；保留项目的桥接封装，不直接以参考 JS 替换。
- `qysg.config.ts` 管理部署 URL 和默认元数据。构建只生成本地产物；提交、推送、发布、部署均需各自授权。
- RSP 受管 Skills 的项目定制写在本文件或 Specs 中，避免下次更新覆盖。使用上方精确版本调用；普通任务完成保持 Change 开放，归档按配置和明确授权执行。
