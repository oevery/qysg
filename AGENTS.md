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

- 在仓库根目录使用 Node.js 24 和 `package.json` 固定的 pnpm 11.4.0。沿用现有依赖和锁文件；没有独立的 typecheck 脚本，不把构建成功视为完整类型检查。
- 新增书源使用 `pnpm new <id>`；实现位于 `sources/<id>.ts`，公共契约与全局注册由 `utils/define.ts` 管理。先复用 `utils/html.ts`、`utils/helpers.ts` 和 `utils/encoding.ts`。
- 书源解析修改先运行 `pnpm exec vitest run tests/<id>.test.ts`；公共工具或跨源修改运行 `pnpm test`。缺少种子或 fixture 时测试可能跳过，报告通过、跳过数量及覆盖缺口。
- 对改动的 TS/JS 文件运行 `pnpm exec eslint <paths>`；项目全量检查为 `pnpm lint`。不对无关文件执行自动修复。
- 涉及构建、模板、桥接或注册时运行 `pnpm build`，并核对预期书源数量、HTML 与 JSON。构建会删除重建 `dist/`，且单源失败可能只打印错误；不能只看退出码。生成产物不手改、不默认提交。
- `pnpm record <id>` 会访问书源网站并写入 `tests/fixtures/<id>/`；只在任务需要且授权范围内刷新，保留现有样本。`guide.md` 的 `text/fixtures` 是历史路径笔误，实际路径以录制器为准。
- 现有测试以本地 HTML 和原生/HTTP mock 为边界。桥接变更测试实际封装，仅替代原生 `callHandler` 等外部边界；不得用全量桥接 mock 证明桥接实现正确。在线网站和 App WebView 验收单独说明。

## 契约与交付

- App 规则参考与既有兼容性审查由 [CONTEXT.md](CONTEXT.md) 导航；审查建议不表示实现已补齐。新增原生能力前核对 handler 名称、参数顺序和序列化，未知字段不凭示例猜测。
- 书源元数据、返回字符串和全局函数名属于 App 消费契约；保留项目的桥接封装，不直接以参考 JS 替换。
- `qysg.config.ts` 管理部署 URL 和默认元数据。构建只生成本地产物；提交、推送、发布、部署均需各自授权。
- RSP 受管 Skills 的项目定制写在本文件或 Specs 中，避免下次更新覆盖。使用上方精确版本调用；普通任务完成保持 Change 开放，归档按配置和明确授权执行。
