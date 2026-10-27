---
kind: feature
summary: 由 Agent 灵活取证，统一导入、冻结与核对 fixture 证据，区分离线语义、真实请求链和人工 App 验收。
---

# Change: source-fixture-evidence

## Proposal
让维护者或 Agent 使用任意适用工具取得网页、网络记录和页面观察后，在没有源或解析器的情况下先导入候选；证据补齐后冻结为现有执行器可回放、可核对独立预期的 fixture。开发和调试复用真实历史，最终 App 实机仍由人工验收。采集方式保持灵活，项目统一接收格式和证据边界，不把“类似真实记录”当作真实采集。

规划阶段仅获编写方案授权；用户随后以“按步骤实施”授权本 Change 的 A→B→C 实施、必要回归与证据写回。上述实施及修复阶段未新增联网采样、不安装浏览器或依赖、不使用登录会话、不提交或归档；在线复测和人工设备验收分别按实际授权执行。

复审后用户以“继续下一步”推进已建议的真实任务试用，本次限定 fqsk 尚未验收的公开章节 read-462751.html：取得实际入口/后续响应和独立页面观察，整理材料后导入、冻结、回放及 verify，保留失败和缺口。只采集一个章节，不整本抓取、不使用登录会话或安装依赖，不提交、不归档；资料留在默认忽略的 tests/fixtures/imports/fqsk-trial-462751-20261026，不覆盖正式样本。没有解析缺陷时不制造实现改动，试用通过不等于新增书源开发、AI 收益或 App 真机已验收。

用户随后授权项目级 Playwright MCP 接入，并以“继续”推进真实采样验证。本轮复用已配置、已缓存的固定版本，通过 MCP 对同一公开章节 read-462751.html 重新采样并走既有验收；独立会话不读取个人 Chrome 登录态，不新增依赖或修改实现。材料保存在已忽略的 tests/fixtures/imports/playwright/fqsk-462751-20261026。MCP 仍是宿主侧可选采样工具，不改变下述 Node 服务不内置浏览器的边界；同章重采不增加不同章节的覆盖数量。

范围为 Node 的样本导入/冻结、薄 CLI、verify 证据汇总、必要回归及流程说明。保留现有 core/app/sources 结构、#src/*、App 消费契约和唯一执行器。现有能力见 [项目设计](../specs/design.md)；本 Change 独立于 [source-devloop](source-devloop/00-brief.md)，不重开已完成任务，不改变其 6/7 与 App 实机未完成状态。

首期不内置浏览器驱动、HAR/Trace 全格式解析器、自动登录/验证码处理、模型服务、Devframe/MCP、常驻服务器、通用断言 DSL 或设备自动化。不顺带迁移目录、全量开启 strict 或修订所有能力接口；这些不是本次证据闭环的前置。

## Spec
### ADDED
- Requirement: 采集由 Agent 或维护者按任务授权选用已有浏览器、网络工具、HAR、保存页面或其他可用材料；项目离线导入统一清单，不要求指定工具、源存在或解析器已完成。工具历史与普通网址访问历史不同，未捕获的请求或响应不能推断补造。
- Requirement: 清单逐项关联材料文件、来源及实际已知元数据，区分原始响应、渲染 DOM、脱敏/转换材料、合成输入与未知信息。时间、HTTP 状态或请求缺失时保留 null/缺口；文件摘要证明文件关联和完整性，不自动证明内容真实或语义正确。
- Requirement: 不完整材料仍可作为 candidate 导入并用于解析开发，明确列出缺少什么。只有具备操作身份、输入、顺序请求及响应的材料才能形成完整回放；真实样本验收还必须具备可追溯的独立预期。截图或渲染 DOM 不冒充原始 HTTP 响应，旧来源声明不被静默升级。
- Requirement: 正式 fixture 的写入是显式动作，验证关联和必要字段后独占创建新文件，拒绝覆盖或大小写冲突；失败不破坏已有 fixture，未完成写入不成为默认可发现的成功场景。既有 HTML 导入、场景格式及默认顶层发现继续兼容。
- Requirement: 独立预期绑定对应输入摘要、观察方法和适用规范化规则，不从被测源结果自动生成或更新。首期标准化正文摘要、字符数和段落数，非正文语义继续由已有源测试负责；声明不支持的规范化方法必须明确不完整，不能跳过后标为已核对。
- Requirement: verify 保留既有本地检查和退出语义，增补逐场景证据结果；默认本地 passed 不表示在线或设备通过。显式要求真实证据时，所选任一场景缺完整真实请求/响应或独立预期均为 incomplete；资料损坏、错误预期或实际核对失败为 failed，退出均非零。
- Requirement: 登录/验证码介入可以是采样流程中的正常交接，保留已取得材料和待续步骤；项目不负责自动恢复浏览器会话。采样登录态、原始凭据与正式 fixture 分离，脱敏变化有记录，离线通过不证明当前认证有效或 App 能取得相同数据。

### Acceptance
#### Scenario: 不依赖源的多种材料导入
- GIVEN 不同工具导出的完整网络材料清单、只有 HTML/DOM 的清单，以及尚不存在的源身份。
- WHEN 离线导入。
- THEN 均可保留 candidate，未知字段不伪造，真实/转换/合成来源分别显示；无网络和浏览器调用，部分材料不会被当作完整回放。

#### Scenario: 显式冻结与样本保护
- GIVEN 请求链、响应文件、独立预期和对应材料摘要均齐全的候选。
- WHEN 预览和正式冻结，再重试同名、输入摘要错误或中途写入失败的情况。
- THEN 预览不写盘，成功输出可供现有 loadScenario/回放使用；冲突和故障非成功，旧文件摘要不变，不留下可被发现的半成品场景。

#### Scenario: 独立预期拦住假成功
- GIVEN fqsk 既有真实两响应与浏览器独立正文预期，以及仅改变正文摘要或输入文件的副本。
- WHEN 通过同一源执行器和正式 HTML 出口验证。
- THEN 原样本通过、错误预期或文件关联失败被拒绝；原始响应、预期和有效失败记录保留，不能靠改预期或只比较 App/Node 一致而通过。

#### Scenario: 范围明确的证据检查
- GIVEN 既有历史详情场景、完整 fqsk 正文场景以及缺预期的记录。
- WHEN 默认 verify 或显式要求真实证据的 verify。
- THEN 默认仍运行原适用检查，分别报告每个场景的来源、完整性、语义核对及未执行的在线/设备范围；真实证据要求仅对所选场景生效，缺项不能通过。旧测试整体通过不被推断为所有场景均已核对独立预期。

#### Scenario: 认证交接不扩大可用性结论
- GIVEN 人工登录或验证码完成后取得的材料，以及认证处仍受阻的部分材料。
- WHEN Agent 整理导入、准备回归与 App 验收说明。
- THEN 保留交接和认证前提，正式输出不含已知凭据字段；已登录浏览器的正文回放不被称为源/App 登录已支持，部分采样也不必阻止独立的解析开发。

## Design
### 当前基线与工作边界
消费仍开放的 source-devloop 当前实现：样本服务已有无源 HTML 导入、独立候选落盘、严格场景加载，运行器已有顺序请求指纹和同一源执行，verify 已组合源测试与实际 HTML 检查。fqsk 已完成单章真实采样和浏览器预期核对，详见 [采样证据](source-devloop/operation-replay.md#fqsk-live-sample-evidence--2026-10-26)。这些前置已存在，不把旧 Change 归档作为依赖。

本次补齐材料整理的统一入口、正文独立预期的关联与实际核对、verify 的逐场景证据范围；不声称旧录制或已完成回归本身错误。首次导入先解决资料组织，源执行失败与资料缺失保持分开。

### 阶段 A：统一候选输入
延续现有 sample.json 候选，增加有版本的 evidence 扩展；Agent 按说明将任意工具材料整理成该清单，服务只验证和复制，不读取浏览器历史、执行清单代码或接管浏览器。清单可关联操作/参数、顺序交换、响应文件、已知请求匹配信息、材料来源、转换说明和独立观察附件；缺字段保持未知。普通 HTML 导入仍走原入口。

CLI 采用 source import <清单文件> --format evidence，默认 format 仍为 html；完整清单和只有页面的清单共用导入服务。清单文件引用只允许受控相对文件并校验真实路径，拒绝越界与符号链接逃逸；保留源文件不变。只实现当前候选规范，不承诺直接吃任意 HAR/Trace ZIP，Agent 可先用已有工具整理。原始敏感采样材料在本地保留，正式材料仅包含必要脱敏内容及关联摘要，未知元数据不靠页面内容补猜。

场景元信息由 samples.readScenario 校验，导入不要求全部响应已取得；缺响应列入 missing，已取得响应仍逐项核对独立预期的输入摘要。严格 loadScenario 保留在回放及资料齐全后的冻结检查，不能借部分材料跳过路径、格式或摘要错误。已有场景逐响应摘要/来源与外层清单冲突时拒绝，不替换旧来源声明。

请求指纹沿用现有 identifyRequest/replayTransport。已观察到的请求、已知默认头与转换规则才可用于构造预期；不能从被测源的本次请求反推指纹。浏览器自动头与 App HTTP 默认头有差异时，逐项说明材料变换与匹配契约，无法确认的差异列为缺口；不一概忽略参数、Cookie/Referer 或放宽全部头匹配。临时站点参数从冻结入口提取，在线规则不硬编码某次采集值。

### 阶段 B：显式冻结与正文预期
新增一个薄入口 source fixture <候选目录/sample.json> --name <场景名> [--preview]，源 ID/操作从清单取得，源文件尚不存在不阻止准备 fixture。预览只给出目标和缺口；正式创建要求完整请求/响应、独立预期与材料关联，缺项返回 incomplete 并保留候选。创建仅表示材料已就绪，不提前声称源行为已通过。

正式输出仍在 tests/fixtures/<id>/，采用 <name>.scenario.json、<name>.expected.json 和唯一命名的响应文件，不整体迁移旧样本。候选先在独立目录验证，完整文件在目标同文件系统的临时目录写好后，用独占硬链接逐项发布，scenario 最后可见，发布失败清理本次创建文件；保留原响应字节，不从解码文本重新生成输入。不修改旧文件，不宣称跨文件原子事务；不支持硬链接的目标会报 I/O 失败而非静默覆盖。默认发现忽略未发布的候选。

response.fileEncoding 是实际文件编码，缺省保留旧 UTF-8 快照语义，原始 GBK 文件须显式标记。HTTP charset 不用作文件编码猜测；冻结保留该标记和原字节，loadScenario 严格解码。saveRun 写入解码文本时将新文件标为 utf-8，避免继承 GBK 标记而破坏重新录制后的回放。

独立预期在 Node 侧用少量纯函数检查，只做首期正文所需的输入 SHA-256、语义摘要/长度和段落数；复用 fqsk 已确认的规范化规则，不自动为未知语言、图片或其他结构套用“去全部空白”。保持既有 fqsk 预期文件可读，字段补充不能改变其原始预期和响应字节。其他操作暂由 Vitest 独立断言保障，不引入 JSONPath/表达式/插件断言引擎；报告对未关联预期保持未知。

### 阶段 C：verify 证据与人工交接
source verify 保留现有调用和本地总体状态，在 runs/checks 增补来源、资料完整性、独立预期实际核对及未执行范围；新信息只增补字段，旧场景缺证据不静默升级也不让默认命令永久失败。新增 --require-evidence 对所有选中场景启用完整真实证据要求；需要只验 fqsk 正文时显式 --scenario 选择该场景，不把历史 info 场景排除在统计之外。未支持的非正文预期在该要求下明确 incomplete。

独立正文核对同时作用于 Node 结果和实际 HTML 出口值，App/Node 一致检查继续保留。默认状态只回答本地检查；在线与设备结果不由样本存在、采集时间、来源声明或一个 passed 推断。负面场景仍留在源/Node/App 回归，不给失败操作另建一套回放器。

guide 补一条完整路径：Agent 自选取证 → 必要的人工认证交接 → 整理并导入候选 → 冻结资料和独立预期 → new/实现 → replay/verify → 有授权时在线复测 → 人工 App 验收。人工验收记录沿已有 Change/Group Verify 保存，绑定实际导入的 HTML/JSON 摘要、App/系统版本、步骤和结果；临时 verify 构建不等于实际导入产物。无需增加常驻服务、独立证据账本或设备结果数据库。

### 实现归属与写回
- src/node/evidence.ts 拥有清单导入、冻结与独立正文核对，复用 samples.ts 的目录保存与场景加载；samples.ts 继续拥有旧 HTML 导入和录制候选，不挤入 core 或 app。
- src/node/verify.ts 拥有检查编排和报告，src/node/cli.ts 与 scripts/source.ts 维持薄入口；运行器只在必要类型/关联处增补，不更换传输或站点实现。
- tests/node/ 覆盖文件、命令和证据核对，tests/sources/fqsk.test.ts 与 tests/app/entry.test.ts 复用真实样本和既有边界；资料整理测试可使用显式合成输入，但不能计作新增站点采样。
- 稳定格式/验收边界写回 design，操作流程写回 guide，CONTEXT/README 仅补必要导航；只记录已实现的能力，原历史证据保留。

## Tasks
- [x] A：定义最小候选 evidence 扩展、来源/未知字段与独立观察关联，提供 Agent 可照填的无凭据示例。
- [x] A：扩展离线 import，支持无源完整/部分清单，校验材料摘要和路径并保留旧导入行为。
- [x] B：实现 fixture 预览和独占冻结，保护既有文件，半成品不进入默认发现。
- [x] B：接入首期正文预期核对，保持 fqsk 既有响应与独立预期不变，不新增解析规则。
- [x] C：接入逐场景证据报告与 --require-evidence，覆盖 Node/正式 HTML，保留旧命令兼容和真实退出码。
- [x] C：按 guide 在隔离目录完成无源材料起步、部分材料补齐和相同冻结输入修复对照；记录手工步骤，不调用模型或自动采样。
- [x] C：补流程/认证交接/人工设备验收指引，运行适用检查并写回稳定事实，保留未执行的在线与实机范围。
- [x] Review P2：拒绝已有逐响应来源与外层清单的冲突，补反例及来源一致时的正常冻结/严格验证对照。
- [x] Review P2：缺后续响应的场景可导入并补齐，已取得材料损坏仍失败；不放宽路径和摘要校验。
- [x] Review P2：原始 GBK 文件按显式编码冻结/回放，重新录制与旧 UTF-8 快照保持兼容，补 Node 与正式 HTML 回归。
- [x] Live trial：取得一个新公开章节的实际请求/响应与独立正文预期，记录工具限制、认证前提和已知/未知元数据。
- [x] Live trial：实际走部分导入、补齐、预览、冻结、回放及严格 verify，使用同一冻结输入定位问题，不从源输出生成预期。
- [x] Live trial：记录失败、人工介入和剩余范围，保护旧样本/默认产物，保持 Change 开放。

## Verify
### Required
- [x] 离线清单导入：不存在源、只有 HTML/DOM、未知请求/时间、完整两响应及混合来源均有实际结果；无网络/浏览器调用，缺项不伪造。
- [x] 冻结文件边界：预览无写入、摘要/路径错误、同名/大小写冲突及中途 I/O 失败有效拦截，旧样本摘要不变，默认发现无半成品。
- [x] 独立语义反例：fqsk 原两响应和独立预期通过；仅改预期、仅改文件、去除隐藏字符过滤的隔离副本分别失败，原始材料不随反例改变。
- [x] 真实 CLI 关闭 stdin：默认旧场景可用；显式要求证据且仅选 fqsk 正文时通过，缺请求/预期或选入历史场景时 incomplete，资料或语义错误 failed，均核对具体原因及退出码。
- [x] 源与正式 HTML 分别核对同一独立预期，不能只证明二者一致；报告对未关联场景/在线/设备保持未知或未执行，认证材料不导致虚假的登录支持声明。
- [x] 适用 Node/源/App 定向回归、pnpm test、两套类型检查、定向与全量 ESLint、专用 outdir 构建及四源 HTML/五份 JSON 核验通过；必要项不跳过，默认 dist 与非本任务输入保持不变。
- [x] 固定版本 RSP check、规划/文档链接和 git diff --check 通过；实施后的实际结果与剩余缺口写回本记录。
- [x] 新单章试用有可追溯材料和 CLI 实际结果，Node/正式 HTML 分别核对独立预期；取不到的材料或无法核对的范围如实保留，不将候选或离线 passed 当作设备验收。

### Planning evidence — 2026-10-26
规划时已核对候选/场景服务、运行器、CLI 和 verify 的实际职责，确认本方案沿用一个执行器且不要求浏览器依赖。当时仅完成规划，尚未执行实现任务与检查，不沿用 source-devloop 的 175 项通过作为本 Change 的实现验收；后续实施证据见下一节。

规划自检：固定版本 RSP check --json 覆盖本 Change 与既有五个 Change，0 错误、0 警告；status 确认本 Change 为 open、0/14，source-devloop 仍为 6/7。逐文件摘要确认既有 93 个代码/样本/配置/文档及 Focus 文件不变，创建时的自动 Focus 已通过 CLI 撤回并恢复原集合；git diff --check、已知链接与证据锚点通过，暂存区为空，HEAD 未变。本次仅新增本规划文件，没有运行实现验收或新增网络采样。

### Implementation evidence — 2026-10-26
本轮在实施前工作区副本上核对范围，未以 Git HEAD 差异冒充本次修改：新增 src/node/evidence.ts 与 tests/node/evidence.test.ts，仅调整既有 cli.ts、samples.ts、verify.ts 三个 Node 实现文件。74 个既有代码/样本/配置输入无丢失，其余输入摘要不变；core、App、四源、模板、旧 fixture、脚本、依赖与锁文件保持原样。文档写回 [设计](../specs/design.md)、[guide](../../guide.md#agent-材料清单与-fixture-冻结)、CONTEXT 和 README；旧 Group 只修正历史验收候选的导航，不改变完成状态。HEAD 仍为 71077dd3e36622852cacad6583893bb1177f5506，暂存区为空，Change 保持 open，不提交、不归档。74 输入清单与旧 Group 的 76 文件验收集合不同，不互换摘要。

回归使用真实 CLI 子进程、关闭 stdin，网络和原生边界以既有离线机制替代：
- 首轮新增 5 项均 RED，/tmp/qysg-evidence-red.json；另在旧实现上证明错误独立预期被忽略、verify 错误退出 0，目标测试 RED，/tmp/qysg-evidence-semantic-red.json。
- 最终 pnpm test --maxWorkers=2 --reporter=json --outputFile=/tmp/qysg-fixture-evidence-final-tests.json：13 文件、186 通过、0 失败、0 pending、0 todo，其中新增 evidence 回归 11 项。覆盖无源/部分导入、未知元数据、来源混合、路径/符号链接/摘要、冲突、原始字节、故障清理和严格证据退出。UTF-8 BOM 反例确认冻结使用原始字节，不经文本解码重写。
- 错误预期测试固定源测试的独立输入，使源测试仍通过而 verify 的 Node 与正式 HTML 独立检查均失败；在隔离副本仅移除 App 的 checkContentExpectation 后，该目标测试因 appExpected 错误变成 passed 再次 RED，/tmp/qysg-evidence-app-mutant.json（1 失败，其余 10 项因目标筛选未执行）。因此新增回归能拦住 App 独立核对缺失，不只比较 App/Node 一致。原始响应和预期未改。
- 隔离流程实际执行无源部分清单导入 → 补齐并冻结 → new 生成 TODO 骨架 → replay 报 implementation.todo → 装入缺少隐藏字符过滤的实现 → verify 报 evidence.content → 恢复已知正确实现 → verify 通过。修复前后使用同一冻结输入及独立预期；这是复用 fqsk 的流程验证，未调用模型、未新增站点采样或测量 AI 轮次/耗时。
- pnpm typecheck:runtime、pnpm typecheck:tools、五个变更 TS 文件的定向 ESLint 和 pnpm lint 均通过，未放宽规则。首轮 lint 的五项语法风格/Buffer 导入问题已修正。

按 guide 原样执行准备输入的 Node 脚本，再依次运行 import --format evidence、fixture --preview、fixture 创建、离线 replay、verify --scenario <冻结场景> --require-evidence 与 pnpm build --outdir <专用目录>，六个入口均退出 0，stderr 为空。verify 的七类检查均 passed，正文命中两响应，requests=complete、expected/appExpected=passed，live/device 均为 not-run。默认 verify 仍发现历史 info 与真实正文两场景；默认通过，整体 --require-evidence 对历史项返回 incomplete/退出 1，没有暗中排除缺项。

专用构建得到四份 HTML、五份 JSON，JSON 与默认 dist 的解析值相同。esbuild 内存打包分别核对实施前副本、当前实现与正式 HTML 内联脚本，四源 JS 逐字节相同：69xku 15459、alicesw 17755、fqsk 18189、po18x 18455 bytes；无 Node/测试/依赖输入或外部 import。默认 dist 的文件/目录 inode、mtime 与文件摘要和操作前快照完全相同。CLI 输出、构建和范围对照留在本地临时目录 /var/folders/mh/vh6mkhdd3t3b_j9nzfbhrc300000gn/T/qysg-fixture-evidence-verify-2ke3zy15，实施前副本为同级 qysg-fixture-implementation-before-mxqruamw；临时文件不作为持久发布产物。

环境失败保留：App 变异首次通过临时项目的 pnpm exec 启动，pnpm 11 因副本无锁文件触发依赖检查/install 尝试，随后报 ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY，/tmp/qysg-evidence-app-mutant-setup.json。没有确认清理、安装依赖或调整全局设置；改用现有本地固定 Vitest 入口取得上述有效 RED。该接线失败不计作产品反例。

最终文档/链接、固定版本 npx --offline -y @oevery/rsp@4.0.0 check --json 与 git diff --check 核对通过，RSP 为 0 错误、0 警告；status --json 确认本 Change 14/14、保持开放，source-devloop 仍为 6/7，App 实机项未勾选。上述结果属于实施自检；未宣称独立正式 Review 或人工设备验收完成。

### Review corrections — 2026-10-26
用户以“修复”授权处理本 Change 只读 Review 的三个 P2；三项均 accepted，范围限 Node 材料/场景边界、必要回归和既有文档写回，不提交、不归档，不新增联网采样。原 Review 的本地复现与对照仍保留在 /var/folders/mh/vh6mkhdd3t3b_j9nzfbhrc300000gn/T/qysg-evidence-review-wVlZIe；下述结果是修复自检，不替代后续正式 re-review。

- 来源冲突：候选检查逐响应原声明与外层清单的摘要和 provenance，冲突返回 evidence.hash/evidence.provenance，不重建成更强来源。新增回归分别拒绝 historical/synthetic/unknown 被外层 recorded 覆盖；来源一致的 historical 正常冻结，Node/正式 HTML 独立预期通过，严格真实证据检查仍为 incomplete。
- 部分材料：samples.readScenario 只读取/校验场景元信息，候选仅使用清单中已取得且摘要已验证的响应核对输入；未取得响应列为 scenario.responses/expected.responses，candidate 可保存。回归实际导入缺第二响应的场景，冻结为 incomplete/不写盘，补齐文件与清单后严格 verify 通过；缺响应期间篡改已取得响应的预期摘要仍被 evidence.responses 拦截。已声明材料丢失、非法路径和摘要错误没有放宽。
- 文件编码：response.fileEncoding 明确磁盘文件编码，loadScenario 严格解码，旧文件默认 UTF-8；冻结保留原字节和标记。saveRun 保存解码文本时显式写 utf-8，不继承原始 GBK 标记。新增合成 GBK 输入使用独立已知字节 CE D2 B5 C4 和文字“我的”，依次验证导入、原字节冻结、CLI 回放、Node/正式 HTML 预期核对、重新录制后回放，并删除新编码标记模拟 HTTP charset=gbk 的旧 UTF-8 快照，结果仍正确。该合成回归不计新增站点采样或浏览器观察。

新增三条真实 CLI 回归先在修复前实现上全部 RED，报告 /tmp/qysg-evidence-p2-red.json，失败分别为错误冻结退出 0、部分导入退出 1、GBK 导入退出 1；不是接线或环境错误。定向修复后通过，最终 pnpm test --maxWorkers=2 --reporter=json --outputFile=/tmp/qysg-evidence-p2-final-tests.json 为 13 文件、189 通过、0 失败、0 pending、0 todo，evidence.test.ts 共 14 项。pnpm typecheck:runtime、pnpm typecheck:tools、变更三份 TS 的定向 ESLint 与 pnpm lint 均通过；首轮定向 lint 的三个花括号、no-new 和测试标题问题已修正，未放宽规则。

本轮仅调整 src/node/evidence.ts、samples.ts、tests/node/evidence.test.ts、guide、design 和本 Change。修复前文件/产物快照在 /var/folders/mh/vh6mkhdd3t3b_j9nzfbhrc300000gn/T/qysg-evidence-p2-before-dtw7xs0b，逐文件比对确认 core/App/四源、模板、CLI/verify、脚本、依赖、旧 fixture 与其他 RSP 记录未变，默认 dist 的文件内容、inode 和 mtime 未变。全量回归包含既有正式构建/App 检查；前轮四源 bundle 字节对照仍适用于未变的运行时/构建输入，没有将本轮工具修复当作新的设备或在线结论。HEAD 不变、暂存区为空，保留全部既有未提交工作。

固定版本 RSP check、文档/链接和 git diff --check 已核对；本 Change 17/17 并保持 open，source-devloop 仍为 6/7，人工设备项未勾选。

### Live chapter trial — 2026-10-26
本轮在前述复审后，按用户“继续下一步”执行 fqsk 另一个公开章节 read-462751.html 的真实任务试用；用户中途提出改用 Chrome/Chrome MCP 取数，作为当前任务的工具选择指导。采集、候选、失败观察、独立预期和 CLI 输出保留在 tests/fixtures/imports/fqsk-trial-462751-20261026（已由既有 .gitignore 忽略），未加入默认顶层场景或覆盖正式 fixture。

实际浏览器采集：当前会话能控制 Chrome 扩展，但没有暴露专用 Chrome DevTools MCP 的 list_network_requests/get_network_request 工具。内置浏览器只能观察到正文资源网址，不能导出其响应体；转用 Chrome 自带 Network 面板，在开始录制后重新加载同一章节，按站点过滤并导出“已清理 HAR”。chrome.sanitized.har 有 38 条页面资源记录，本次只选择入口与对应正文接口两个真实 GET：均 HTTP 200，均包含响应正文。请求开始时间为 2026-10-26T13:55:36.400Z / 13:55:37.376Z，HTTP 字符集均 UTF-8，保存的 UTF-8 响应文件分别为 19838 / 10678 bytes；整个 HAR 的已知凭据请求/响应头计数为 0。没有额外用 Node fetch 补取正文，也没有自动登录或验证码操作。

表示与匹配边界：HAR 提供浏览器解码后的 content.text，本轮按 UTF-8 保存并标记 fileEncoding，不冒充压缩线缆字节。场景保留实际方法、完整网址、正文 Referer、状态、HTTP 头和时序；capturedAt 明确由 HAR 开始时间加实际耗时得出。请求匹配指纹按已有 App/core 契约规范化，补已知 Origin/User-Agent 默认值；浏览器传输头及与 App 默认头的差异逐交换记录在 transformations，原始实录仍由 HAR 摘要与条目索引关联。没有证明真实 App 原生网络在这些默认头下取得同一正文，也未将浏览器头冒充 App 实际发送记录。

独立预期在首次运行被测源前完成：Chrome 原生 AX 中的 19 条段落文本逐条与只读正文 DOM 观察精确核对，其中首段仅为已知 aabook_readfile 协议标记；规范化移除该段后，正文为 18 段、3145 字符，SHA-256 为 1dad70885913aeab46c138d619893e4e69a549d2ca6ca675a8df657fee5045d2。独立 Python stdlib HTMLParser 仅消费 HAR 响应，排除 script/style 与 aria-hidden 子树，按相同公开规范化再次得到相同摘要、长度和段数；没有调用源解析器或从其输出生成答案。原 AX/DOM、HAR 和两次预期整理的候选均保留。

实际 CLI 顺序与结果见 cli-results.json：partial-import 为 candidate/退出 0，缺 scenario/expected；partial-freeze 为预期的 incomplete/退出 1，未发布半成品；full-import、preview、freeze、replay、verify 均退出 0，stderr 均为空。严格 verify 使用 frozen/chapter-462751.scenario.json，七类检查 passed：两套类型检查、fqsk 源测试（19 通过、0 失败/跳过）、两响应回放、独立正文证据、隔离构建及正式 HTML。requests=complete、expected/appExpected=passed；verify 本身为离线执行，live/device 仍为 not-run。本轮未发现需要修改的源解析缺陷，没有为体现“修复”而改实现。

失败和工具限制未隐藏：web.run 未返回可用页面/文档内容，没有可用 HTTP 状态可据此判断站点失败；Context7 查询受月度额度限制，随后直接读取官方 Chrome DevTools MCP 工具文档确认响应体导出接口，未申请密钥或安装软件。首次内置浏览器段落预期因嵌套可访问性节点切断连续段落而被边界检查拒绝，browser.oracle-attempts.json 保留该结果；另保留将协议标记独立成段时的初始计数候选，规范化修正发生在首次执行源之前。Chrome 原生界面曾因窗口状态变化拒绝一次操作，重新观察任务标签后才继续；收尾时任务标签已非选中状态，因此没有再操作其他窗口。未要求人工认证，但用户提供了一次 Chrome 采集路径指导，不称为无人介入的全自动开发。

本轮永久修改仅本 Change，新增实录和临时整理文件均处于已忽略目录；修复前工作区基线在 /var/folders/mh/vh6mkhdd3t3b_j9nzfbhrc300000gn/T/qysg-live-trial-before-aw_lwf3p。逐文件摘要、默认 dist 内容/inode/mtime、HEAD 和空暂存区检查通过，代码、依赖、既有正式 fixture 与旧 Group 均未变。未重复执行未受影响的全量 189 项回归，复用其上轮结果；本轮新执行的验收为上述真实单章、CLI/verify 与独立观察核对。固定版本 RSP 与 diff 检查完成，Change 为 21/21 且保持 open，source-devloop 仍为 6/7。

### Playwright MCP chapter trial — 2026-10-26
本轮复用项目 .codex/config.toml 的 @playwright/mcp@0.0.83，使用本机 Chrome 独立会话，通过实际 stdio MCP initialize、tools/list 和 tools/call 完成采样；进程仅使用已缓存包，未安装浏览器或改变全局配置。当前会话没有暴露专用 Playwright MCP 工具，标准协议调用证明服务和浏览器链路可用，不证明宿主动态工具注册已完成。采集进程退出 0、stderr 为空，已关闭本次独立浏览器。

Network 有 36 项页面资源，本次仅选入口和对应动态正文两个实际 GET（请求序号 1、25），均 HTTP 200。browser_network_request 分别保存详情与 response-body，两份 UTF-8 文件为 19838 / 10678 bytes；两份详情中已知凭据头计数均为 0，不扩展为全部页面资源的凭据审查。没有另用 Node fetch 补响应，也没有登录、验证码或人工网页操作。capturedAt 保留实际导出完成时间 2026-10-26T14:45:38.553796Z / 14:45:38.561572Z，不冒充网络到达时间；MCP 未提供 reason phrase，statusMessage 保持空字符串。

独立预期先于源执行取得：browser_snapshot 的正文子树有 19 个非空段落，其余空段和嵌套 insertion 不截断正文；逐段与只读 DOM 观察核对。首段仅含协议标记，确认后移除，正文为 18 段、3145 字符，SHA-256 为 1dad70885913aeab46c138d619893e4e69a549d2ca6ca675a8df657fee5045d2。Python stdlib HTMLParser 排除 aria-hidden、script/style/noscript，分别核对原响应的 18 个正文段落和整体规范化文本。预期没有消费源结果，与先前同章实录相同不表示扩大章节覆盖。快照 SHA-256 为 3a31e430a9fa808bb54a99e34d8cc562379f7015d8f6936fcbcb97d8f672ae5e。

CLI 实际结果见本轮 cli-results.json：import、preview、freeze、replay 和 verify 均退出 0、stderr 为空。严格 verify 选择 frozen/chapter-462751.scenario.json 并要求 --require-evidence，七类检查 passed；fqsk 源测试 19 通过、0 失败/跳过，requests=complete、expected/appExpected=passed。两份冻结响应字节与原导出相同，正文摘要、长度、段数及标准 oracle 字段不变；额外 crossCheck/snapshotSha256 说明留在原预期与观察文件，冻结仅发布当前支持的标准字段。verify 是离线执行，live/device 仍为 not-run；真实浏览器取数和人工 App 原生网络验收分开。

保留的整理失败均发生于临时验收脚本，没有修改产品或从源输出重写答案：oracle-attempts.json 记录首次把原响应的 18 个 p 与渲染后含协议标记的 19 个段落直接比较而拒绝，确认标记结构后才建立预期；preparation-attempts.json 记录最初错误要求 HTTP reason phrase 非空，随后如实保留空值；scope-check-attempts.json 记录曾错误要求冻结保留未纳入标准的辅助 oracle 字段，后续按现有契约核对并保留原观察。工具原始调用、失败候选和整理脚本均可追溯，不将接线失败当作源缺陷。

本轮仓库永久修改仅本 Change，其余新增材料在忽略目录；基线与临时脚本在 /var/folders/mh/vh6mkhdd3t3b_j9nzfbhrc300000gn/T/qysg-playwright-live-fr_oslkv。范围检查核对已有代码、工具配置、依赖/锁文件、正式 fixture、旧 Group、默认 dist 的内容/inode/mtime、全局配置、HEAD 和空暂存区；不因取样通过修改既有实现。全量 189 项回归复用此前适用结果，本轮新执行上述严格 verify。最终固定版本 RSP 与差异检查结果见本轮 scope-comparison.json/checks.json，Change 保持开放，既有完成项不重开，source-devloop 的 App 实机项继续未完成。

### Test maintenance correction — 2026-10-27
用户授权修复测试维护性问题及已建议的小范围去重，不提交、不归档、不重新采样。P3 源码文本耦合 accepted：原永久流程测试按精确缩进删除 fqsk 私有循环，等价地添加大括号也会使故障注入前提失败。现改为在隔离项目中复用已知正确源的公开 content 操作、追加显式合成污染段落；同一冻结输入与独立预期保持不变，Node 和正式 HTML 均必须报告 expected/appExpected=failed，恢复原源后严格 verify 通过。该测试不再解析或替换生产源的私有实现；历史隐藏字符变异和原始失败/审计报告仍保留，真实 fixture 的隐藏字符断言未删。

录制 saveRun 与冻结 freezeFixture 共用 samples.responseHeadersForStorage，过滤规则、输出格式和失败语义未变。两条实际落盘回归覆盖 Set-Cookie、Cookie、Authorization、Proxy-Authorization 的大小写变体；录制回归同时核对正常 content-type 保留。tests/node/project.ts 仅复用四个测试文件的临时目录登记/清理及显式路径复制/依赖链接；各文件仍拥有独立目录集合、输入清单、故障注入和业务断言，不增加全局测试状态、通用场景选项或生产依赖。生成矩阵的覆盖保护去重由 [authoring-cli](source-devloop/authoring-cli.md#test-maintenance-correction--2026-10-27) 记录。

全量 pnpm test --maxWorkers=2 为 13 文件、228 通过、0 失败/跳过/todo；逐项测试身份对照确认原 227 项全部保留，仅增加一项集中覆盖同名/大小写冲突保护的测试。两套类型检查、8 份变更 TS 的定向 ESLint 与 pnpm lint 均通过。全量同时执行真实构建/App 回归及 Node 故障分支，默认 dist 不被替换。另在隔离副本中仅为 fqsk 循环添加等价大括号，新流程测试仍通过（1 项目标通过、其余 14 项因显式筛选未执行），证明修复不再依赖原循环文本；真实工作区源未改。

修复前快照与报告位于 /var/folders/mh/vh6mkhdd3t3b_j9nzfbhrc300000gn/T/qysg-test-cleanup-LKvGD0，包括 tests-final.json、format-proof.json、format-proof.mjs 与 scope-summary.json。本轮仅调整两个 Node 落盘实现、五个既有测试、新增一个测试帮助文件及两个所属 Change 的验证说明；真实 fixture、独立预期、alicesw 来源/时间与关联摘要、原始失败/审计、core/App/四源、构建/verify 实现、依赖和其他既有输入均保持不变。HEAD、空暂存区及默认 dist 内容/inode/mtime 未变。

固定范围复审以本次修复前快照为比较点，追踪 CLI record→recordOperation→saveRun、CLI fixture→freezeFixture 两条真实写入路径，以及公开操作污染→Node/正式 HTML 独立预期拒绝、测试目录创建/复制/清理和八种生成组合。判断为 clean，无未解决可行动问题；这是主 Agent 的复审，不声明独立 worker 审查。固定版本 RSP 与差异检查通过，Change 保持开放，App 在线/实机与旧 Group 6/7 的边界不变。

### Limits
初次本地工具验收不以新增真实采集、登录/验证码实际交接或设备结果为前置。后续真实试用新增了上述一个公开章节，与既有单章共同形成两个冻结章节的有限证据；新实录仍留在忽略目录，不等于默认永久回归覆盖已扩展。其他章节、po18x 完整真实分页链、在线长期可用性、App 实机以及 AI 轮次/耗时收益继续由实际范围另行验证；不自动清除 source-devloop 的剩余项。

独立预期首期仅覆盖正文及既有 fqsk 规范化方法；其他操作仍由源测试保障。来源是采集者声明，摘要不认证真实性；凭据响应头过滤不等于自动识别正文秘密。登录/验证码交接仅验证材料记录，无真实会话恢复；硬链接冻结不承诺跨文件事务、并发写入或断电恢复，不支持硬链接的目标按 I/O 失败处理。

Playwright MCP 的本轮实测覆盖一个公开章节的取数与本地验收，未实测人工登录/验证码交接、宿主工具列表重新加载或 App 实机。当前会话须由宿主重新连接 MCP，必要时新建会话或重启客户端后，另行确认工具暴露；不能把标准协议采样成功写成这些范围均已完成。

## Blockers
None
