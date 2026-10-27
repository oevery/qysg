---
kind: feature
summary: 复用现有服务提供非交互生成与预览、结构化命令和隔离验证汇总，完成冻结页面的新源与修复任务，保留真实站点和 AI 收益缺口。
---

# Change: source-devloop/authoring-cli

## Proposal
让维护者与现有命令型 AI 通过可发现、非交互、结果明确的命令完成初始样本导入、书源生成、执行、定位和检查，不必自行临时写 mock 或手动拼装测试。范围为 scripts/new.ts、导入/record 命令适配、统一命令入口、检查汇总、guide.md 和行为测试；样本、源操作、录制和构建必须调用已有服务。参见 [Group Brief](00-brief.md)。

历史生成器曾有 POST helper 缺导入和关闭发现未声明的问题，现已随 source-layout/operation-replay 修复并迁到内部骨架，未完成解析明确报 implementation.todo。本 Change 继续补齐非交互生成、预览/写入、验证汇总及一致反馈，不重复修补旧接口；不能将“没有 MCP 或 Web UI”当作缺陷。

新能力必须以新增源/修复任务的可观察步骤验收，不承诺未经实测的 AI 成功率或耗时下降。不内置模型服务、自动改代码代理、Devframe、MCP 或调试服务器。2026-10-26 用户授权实施、必要验证和缺口记录，不提交、不归档，不刷新真实站点或调用新的模型 API。

## Spec
### MODIFIED
- Requirement: 非交互生成复用已有内部契约骨架，GET/POST、发现/登录开关和合法字符串输入均生成可编译、引用完整、能力声明一致的结果；未实现解析保持明确状态，不伪装为完成。
- Requirement: 生成行为分为纯生成与文件写入；CLI 负责选项/目标目录，纯生成返回候选文件内容，预览与写入共用同一路径；已存在文件默认拒绝覆盖。

### ADDED
- Requirement: 支持无问答的已有样本导入、生成、执行、回放及验证入口，原有 pnpm new/record/build/test 可作为薄兼容入口保留；所有入口调用同一业务服务，不复制请求、解析、录制或构建逻辑。初始导入不要求源存在，指南交代从网址经外部浏览器/已有工具保存页面到导入的步骤，不新增内置抓取器。
- Requirement: 结构化模式 stdout 只输出有版本的 JSON 结果，人类日志到 stderr；有稳定的源/操作、结果状态、失败类别、字段/请求定位、检查通过/失败/跳过及详细样本位置。默认摘要不倾倒整个 HTML/正文，按需读取证据；敏感值不输出。
- Requirement: 命令通过明确退出码区分成功与失败/未支持，必要检查未执行或跳过不得汇总成通过。执行命令透传请求/操作预算和取消信号，超时、操作截止或 SIGINT 等主动取消形成非成功终态、结构化报告和资源清理；不吞掉取消后继续录制。离线运行和检查默认不联网，不产生未请求的源文件或 fixture 写入。
- Requirement: 验证入口覆盖适用类型检查、源操作回放、App 契约和构建产物，并诚实报告缺口；调用已有验证服务/工具，不实现第二个测试框架。

### Acceptance
#### Scenario: 非交互创建与检查
- GIVEN 隔离目录和 GET/POST×发现/登录组合及含引号/反斜杠的合法名称。
- WHEN 以完整参数生成骨架、执行公开操作并运行检查。
- THEN 命令不等待 stdin，不缺 helper 绑定，开关一致；未完成解析得到明确诊断，现有文件不覆盖，预览不写盘。

#### Scenario: 从网址或外部页面开始建源
- GIVEN 一个新站点网址或外部已保存页面，没有已注册源、完整解析器或现成回放场景。
- WHEN 按 guide 在任务授权范围内用外部现成工具采样并导入已有文件，生成骨架后执行/检查；解析失败时读取候选，补充独立确认的请求及预期后再次验证。
- THEN 不必先写完源或临时录制脚本才能取得初始材料；未知信息明确列出，只有 HTML 时不宣称完整请求回放通过，失败响应可按路径读取，流程复用同一导入与执行服务。

#### Scenario: JSON 反馈驱动修复
- GIVEN 一个请求编码错误和一个 DOM 必需字段失配的源任务，具有预先确认的独立预期。
- WHEN 从命令执行并读取报告。
- THEN 不需要另写临时 mock 就能观察实际错误请求、对应响应、字段路径与失败原因；修正后用同一命令得到成功，预期不从被修复实现重新生成。

#### Scenario: 一次新增与一次修复的收益
- GIVEN 一项仅有网址或外部页面的隔离新源任务，以及一项使用相同冻结输入的已知缺陷修复任务，保留改造前工作步骤。
- WHEN 维护者或现有 AI 按 guide 完成任务。
- THEN 记录前后额外脚本/手工 mock、命令、失败定位与检查结果；新流程无需复制桥接和请求算法。只有实际记录了 AI 轮次/耗时才报告相应变化，没有实验则明确收益未实测。

## Design
已满足的技术前置：复用仍开放的 artifact-integrity/source-layout 构建服务和 operation-replay 的运行、导入、录制/回放、预算/取消及最小入口。实施前 70 文件候选指纹为 30b06b145e20b33d3a531448e7711148e03bff51361c9a8d0b03ec405b6e5200，159 项和类型/构建验证见 [operation-replay 的 P2 修复记录](operation-replay.md#p2-correction-evidence--2026-10-26)。归档不作为实施前置。

使用 Node parseArgs 提供 source help/new/import/run/replay/record/verify，默认为版本化 JSON；原 pnpm new 交互入口和 pnpm record 批量入口保留，带参数的 new 调用同一非交互服务。命令拒绝不适用选项、重复执行场景及网络/回放冲突；未增加依赖或第二套 CLI 框架。

generateTemplate 为唯一纯骨架，预览返回内容，writeSource 校验已有文件及大小写冲突后以 wx 独占创建；ID/名称/URL/方法在生成边界检查，GET/POST 和发现/登录开关进入同一模板。未完成解析仍请求页面并报告 implementation.todo；不生成一批默认跳过的空测试。

运行、回放、单操作录制直接调用 runSource/recordOperation；初始导入调用 importSample，并支持显式已知元数据。Node runSource 仅增加按需 requests[].match，提供实际方法、脱敏地址和匹配指纹，默认输出不变。缺请求证据先补资料，不从解析输出生成预期；完整响应按候选目录读取，不打印凭据请求头/body。

verifySource 顺序调用本地固定依赖的两套 tsc、目标源 Vitest JSON 报告、所选场景、buildSources 临时完整候选，再通过实际 HTML 的公开函数和原生请求替身核对装配/请求/序列化。源测试拥有独立语义预期；App 对照只核对所选场景，不等同于全平台验收。源测试/场景缺失、空测试、skip/todo 及任一检查失败均非通过；Vitest 的 pending 与 todo 合并计入 counts.skipped，保持现有报告结构。工具各限 30 秒；App 异步调用包装为已有 runSource 操作以复用预算/取消，不另写超时循环。App VM 的 timeout/interval 及对应 clear 方法绑定本次 happy-dom，完成、截止或取消后由现有 close 清理，不绑定 Node 原生计时器或另建资源管理层。临时目录清理，默认 dist 不变；不录制站点、不安装工具，不提供任意代码沙箱。

guide.md 给出外部保存页面、导入、预览/写入、执行、读取候选、修正及 verify 顺序，包含状态/退出码、预算、回放范围和独立预期约束。README/CONTEXT 只提供入口；AGENTS 与 design 分别保留操作规则和稳定边界。没有新增 ADR、模型服务、MCP 或可视化界面。

## Tasks
- [x] 记录从外部页面开始建源及相同冻结输入修复任务的改造前步骤，不调用新的模型 API。
- [x] 将现有内部骨架接入非交互生成、预览与独占写入，验证八种组合、字符串、未完成状态和禁止覆盖。
- [x] 接入导入/运行/录制/回放及验证命令，复用已有服务并透传预算/取消。
- [x] 提供版本化 JSON、帮助、退出码、通过/失败/跳过汇总和按需候选/匹配信息。
- [x] 更新 guide 与相关入口，说明外部采样、候选排错、独立预期及真实/合成/未知边界。
- [x] 完成真实子进程、生成源行为和隔离新增/修复对照；保留失败与未实测收益。

## Verify
### Prior evidence
旧生成器探针确认 POST helperImport 不含 parsePage，但生成调用存在；hasFind=false 没有 enabledFind=false。原 20 项解析测试不覆盖生成器，不是新命令正确性的证明。

### Required
- [x] 临时目录覆盖八种组合、字符串输入、已存在/大小写冲突、预览与默认输出；实际编译并调用生成代码。
- [x] 真实进程关闭 stdin 解析 stdout，验证失败/取消退出和无意外写入；执行器请求/操作截止、SIGINT、App 异步等待和外部检查工具取消均有结果。
- [x] 两套类型检查、pnpm test、定向及全量 ESLint，正式构建和四源实际产物核验。
- [x] 隔离新源从外部保存页面导入起步，解析未完成保留候选；同一冻结输入下定位并修正请求编码/必需字段失配，再验证通过。
- [x] 按 guide 核对帮助和四源验证命令；记录真实/合成范围及未测量的 AI 轮次/耗时。

### Implementation evidence — 2026-10-26
- 基线为 HEAD 71077dd3e36622852cacad6583893bb1177f5506 上既有未提交候选，输入指纹为上列 30b06b...；完整实施前副本用于命令/产物对照。旧 source new（完整参数）及 source verify 实际均退出 1，JSON 为 cli.input；交互 new 的五个问答由原实现确认。未变更前序源业务、App 或 core。
- 新 tests/node/authoring-cli.test.ts 共 11 项：八种 GET/POST×发现/登录组合均以关闭 stdin 的真实命令预览/写入，内容一致；名称含引号与反斜杠，产物经 esbuild 编译/导入后调用真实执行器，核对实际请求与 implementation.todo。覆盖非法 ID/URL/方法/空名称、能力冲突、预算、保留名、重复及大小写冲突、已知导入元数据、旧 new 参数入口和 JSON 帮助。
- 隔离任务先仅保存合成 HTML，再通过 CLI 无源导入，未知元数据为 null；建立人工给定的四个请求场景，生成源请求页面后返回 TODO 并保存失败响应。实现搜索/详情/目录/正文后，在冻结场景和独立的书名、作者、目标链接、章节、正文预期下完成四操作、类型、源测试、完整构建和实际 App 出口对照。页面与预期均在测试中明示，不冒充真实新站点或未知 HTTP 采集。
- 同一输入下分别移除搜索关键词编码和改错必需字段选择器，真实命令得到 mismatch/scenario.requests 与 parse/book.name、requestId=1；details 的实际地址展示错误查询键而查询值保持脱敏。修正后再次 verify 通过，未修改场景或独立预期。源测试单独改成错误预期时，即使 App 对照通过，总报告仍失败；缺源测试、缺场景、显式跳过和空测试均非通过。
- run/record 的请求等待、操作截止、迟到响应和 SIGINT 继续复用既有真实子进程/执行器回归。新 verify 的外部工具等待使用真实子进程，只替代外部工具为长期等待进程，SIGINT 后报告 cancelled、退出 130、不继续构建；App 帮助永不返回的反例以 100ms 操作预算返回 timeout。默认 dist 保留文件未改变，临时项目与候选均清理。
- 最终 pnpm test 的 JSON 报告为 12 文件、170 通过、0 失败、0 跳过；原 159 项全部保留。pnpm typecheck:runtime、pnpm typecheck:tools、六个变更 TS 文件的定向 ESLint 和 pnpm lint 均通过，类型严格度未放宽。接线初期一处正则转义使 tsc/tsx 加载失败，改用已验证模板的单内联入口读取；导入/排版 lint 问题也已修正，未弱化测试。
- 实际执行 pnpm --silent source help 与四个 source verify <id>：四源均退出 0、6 类检查通过，源测试分别为 5/5/18/6，默认回放各为 info，stderr 为空；默认 dist 的文件内容和 mtime 均未改变。默认场景覆盖范围已写入报告和 guide，不把详情回放当作全操作真实采集。
- 正式 pnpm build 成功；核对 4 HTML、4 单源 JSON、all.json，五份 JSON 与实施前解析值逐字段相同。四份内联 JS 与实施前逐字节相同，依次为 15459/17755/18104/18455 bytes，HTML 字节数也未增加。实际 HTML 就绪/帮助/详情通过真实安装器/桥接，仅替代 callHandler；esbuild 内存复建一致，metafile 无 src/node、tests、node_modules 输入或外部 import。
- 初次实施输入共 72 文件，SHA-256 为 9ddcdbda5bdc5feb4a5493c823db876807c4d4f9c61f44cd8b6bbcdce572d18c，沿用前序路径/NUL/字节/NUL 算法；实现变化仅 scripts/new.ts、Node 的 cli/new/run/verify 及新 authoring-cli 测试，未增加依赖。原 20 个 HTML fixture、依赖锁文件、唯一 imports 及 RSP 受管 Entry 字节未变；未访问真实站点、调用新模型、暂存、提交或归档。
- 固定版本 RSP check --json 为 0 错误、0 警告；status 确认 authoring-cli 为 11/11、五个 Change 均为 open，Group 离线集成项为 5/7，真实动态样本与 App 实机两项仍未完成。git diff --check 通过，暂存区为空，HEAD 未变。上述为本次实施自检及组合检查，不声明已完成独立复审。

### P2 correction evidence — 2026-10-26
- 本轮 review 的两个 P2 均 accepted；用户随后授权修复、回归及本记录更新，不提交、不归档。修复前候选为上述 72 文件 9ddcdb...，HEAD 仍为 71077dd3e36622852cacad6583893bb1177f5506；此前 170 项通过没有覆盖这两种反例，保留原实施证据。
- P2-1：源测试一项通过、一项 it.todo 时，原报告错误地为 passed/退出 0。verify 现在将 numPendingTests 与 numTodoTests 合并计入既有 skipped 数量；真实 CLI 回归核对 passed=1、failed=0、skipped=1、source-tests=skipped、总状态 incomplete/退出 1，并要求其余检查通过，避免由无关失败制造非零退出。
- P2-2：App VM 缺少标准计时器造成合法操作误报。仅在 verify 的本次 DOM 上绑定 setTimeout、clearTimeout、setInterval、clearInterval，复用原有 finally/close。真实 CLI 用合成冻结正文和独立字面量预期验证正常等待、撤销回调、App/Node 一致及完整检查通过；App 帮助留下 60 秒 timeout/interval 后，成功和 100ms 操作截止两条路径均能及时退出，截止报告 timeout，Node 正文回放仍成功。
- 新增 3 项回归，authoring-cli 从 11 项增至 14 项；原外部工具 SIGINT 用例保留，增加 App 已实际创建长计时器后的 SIGINT：探针只观察 happy-dom 的真实调度，不替换运行器或桥接，核对取消报告、退出 130 和子进程结束。初版探针观察 Window 子类原型，未触及构造时绑定的 BrowserWindow 方法，曾出现 5 秒测试超时及“未进入指定等待”；核对依赖实现后改到实际边界，保留 10 秒子进程看门狗及 15 秒用例期限，不放宽产品预算。
- 回归有效性：将最终回归置于修复前 verify 实现的隔离副本，筛选的 3 项目标检查均按预期失败；修复后 3 项通过，其余 11 项仅因筛选未执行。另在隔离副本中仅移除 App DOM close，SIGINT 用例实际进入计时器等待并报告“取消后未退出”，1 项失败；副本已清理，没有在真实工作区实施变异。该反例验证后台计时器清理确为被测行为。
- 最终 pnpm test --reporter=json 为 12 文件、173 通过、0 失败、0 跳过、0 todo，包含原 170 项。pnpm typecheck:runtime、pnpm typecheck:tools、两个变更 TS 文件的定向 ESLint 和 pnpm lint 均通过；测试接线阶段的 6 处格式问题已定向修正，无测试删减或断言弱化。
- 实际重跑 pnpm --silent source verify 的四源命令：每源 6 类检查 passed，源测试分别为 69xku 5、alicesw 5、fqsk 18、po18x 6，退出均为 0、stderr 为空。pnpm build --outdir 使用专用临时目录，核对 4 HTML、4 单源 JSON 和 all.json；5 JSON 与修复前解析值相同，4 份内联脚本逐字节相同，大小仍为 15459/17755/18104/18455 bytes。默认 dist 的内容、inode 和 mtime 均未变。
- 最终实现输入仍为 72 文件，SHA-256 为 ffda9e5a75308e921a72c7af08c44e0ef145fcca55541ec40c2693b7bf6b3aad；相对修复前仅 src/node/verify.ts 与 tests/node/authoring-cli.test.ts 不同，真实源、core、App、模板、依赖、锁文件和历史样本均未变。修复只补齐计时器，不将本地 VM 称为完整浏览器；真实动态响应、po18x 完整真实分页链、App 实机和 AI 收益仍未验收。本节为实施自检，不声明独立复审通过。
- 固定版本 RSP check --json 为 0 错误、0 警告；status 确认 authoring-cli 仍为 11/11、五个 Change 全部 open，Group 保持 5/7，真实动态样本和 App 实机两项未完成。git diff --check 通过，暂存区为空，HEAD 未变；未联网采样、提交或归档。

### Test maintenance correction — 2026-10-27
用户授权实施已建议的小范围测试去重，不提交、不归档。八种 GET/POST×发现/登录组合继续逐项验证预览不落盘、预览与写入一致、实际编译/请求和 implementation.todo；仅将与组合无关的重复覆盖检查集中到一项真实 CLI 用例，同时验证同名及大小写冲突均退出 1、报告 source.exists、原文件内容不变，移除原帮助用例中的重复大小写检查。authoring-cli 从 14 项变为 15 项，没有删除原有测试身份或关键分支。

本文件与 build/commands/evidence 测试复用小型临时目录/项目复制帮助，输入清单和业务断言仍由各自测试拥有，不统一子进程协议、故障边界或场景逻辑。共同验证见 [source-fixture-evidence](../source-fixture-evidence.md#test-maintenance-correction--2026-10-27)：全量 13 文件、228 通过、0 失败/跳过/todo，两套类型检查、定向及全量 ESLint 通过；原 227 项全部保留。生产 CLI、生成器、运行时和 App 实现未改，没有据此声称实际 AI 或开发耗时改善。修复前快照和报告位于 /var/folders/mh/vh6mkhdd3t3b_j9nzfbhrc300000gn/T/qysg-test-cleanup-LKvGD0；Change 保持开放，旧 Group 的设备验收项不变。

### Workflow comparison
| 任务 | 改造前入口/步骤 | 本次实际结果 |
| --- | --- | --- |
| 外部页面起步建源 | 已有 import/run；new 需回答五个问题，无命令预览，完整参数的 source new 失败 | 无源 import → 非交互 preview/写入 → TODO 候选 → 实现 → 同一场景回放/verify；不另写桥接或请求替身 |
| 相同输入修复 | 已有操作级诊断，但没有 verify 汇总；需分别调用两套类型检查、源测试、构建并另核对 App 出口 | 两种缺陷均由同一 run 定位，修正后 verify 汇总；预期和响应保持冻结，错误独立预期能阻止通过 |

改造前步骤根据原入口与直接调用结果核对，未做耗时基准；改造后由上述隔离任务实际执行。录制/导入/回放本身来自 operation-replay，本 Change 的增益是无需问答/临时预览脚本以及集中检查反馈，不把前序能力重复计为新增收益。没有真实 AI 对照或新的站点采样，不报告轮次、成功率或耗时降低。

### Limits
CLI 通过不证明新站点当前在线或 App 原生消费全部正确；联网采样和新模型实验需具体授权。Devframe/MCP 不计入验收，不作为缺失基础设施补建。

后续 fqsk 单章采样与修复由 [operation-replay](operation-replay.md#fqsk-live-sample-evidence--2026-10-26) 记录；本文件保留上述历史候选及检查范围，当前组合候选和集成状态见 [Group Brief](00-brief.md)。

## Blockers
None
