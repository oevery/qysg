---
kind: feature
summary: 四源统一内部操作、独立 DOM 与请求感知回放，完成 fqsk 单章真实采样及隐藏正文污染修复，保留其他样本与设备缺口。
---

# Change: source-devloop/operation-replay

## Proposal
让现有四源同一操作流程能够在 App 执行、在本地录制或离线回放，并产出可追踪的请求与解析证据；其余三源已迁入内部接口，旧接线已移除。首次建源另支持导入外部已有页面，不要求先写完源或解析器。范围为实际源操作、Node/原生/回放环境、样本导入、scripts/record.ts、fixtures/测试及相关公共工具，参见 [Group Brief](00-brief.md)。

本边界修正的历史缺陷：alicesw/69xku 搜索特殊关键词会截断；po18x A→B→A 分页反复请求；编码工具对未支持字符静默删除，宣称的全编码范围不实。原录制器另写请求，fqsk 正文测试用合成第二响应，不能证明真实动态链。录制器异常响应覆盖旧样本的路径由静态代码确认，尚无实际损坏记录。

这项新增能力的直接消费者为源回归、录制命令及后续 CLI。不是建设通用事件总线、数据库或调试服务器。不增加自动登录/过盾和任意代码沙箱承诺，不执行新的模型 API 调用。2026-10-26 用户已授权本 Change 实施与必要验证，不提交、不归档，也不刷新真实站点样本。

2026-10-26 后续另获 fqsk 单个公开章节的定向联网采样与本地验收授权，保留失败与缺口，不提交、不归档；具体边界见 Group Shared Constraints。此前未联网的历史证据保留。

## Spec
### ADDED
- Requirement: 统一执行服务接收源、操作及输入，调用实际源逻辑并返回结果/诊断；App 与本地环境共享请求构造和解析流程，环境只承担网络、DOM、缓存等外部差异。Node 没有原生能力时明确报告 unsupported，不能静默退化。
- Requirement: 录制在真实操作的外部请求边界保存方法、地址、必要的已脱敏匹配信息、响应、状态/字符集及采集时间；操作输入成为场景种子，不再由另一份 testSeeds 请求模板复刻站点算法。历史样本可显式适配，缺请求信息不可伪称完整回放。
- Requirement: 初始样本导入接受外部已保存页面及已知来源/请求信息，不依赖源已注册或解析成功，默认不联网、不覆盖成功样本。未知状态、字符集、请求参数和采集时间标为未知；只有 HTML 时可用于解析探索，补足独立请求证据前不能宣布完整请求回放通过。不新增抓取平台或把导入变成第二份站点请求算法。
- Requirement: 回放匹配实际方法、已编码 URL/表单和操作顺序；意外请求、未消费必需响应或缺样本明确失败，不回退到空 200 或真实网络。多请求动态正文和多页目录均可复现。
- Requirement: 正常数据、无结果、网络/解析失败、请求不匹配、超时、主动取消及不支持能力有可区分报告，带源/操作、关联请求和字段路径；默认输出摘要，完整页面/正文按需读取，敏感数据不进入报告。
- Requirement: 本地执行有可配置的有限单请求等待上限和整个操作截止时间，并支持调用方取消；报告记录实际生效预算，单请求迟迟不返回时不能只依靠分页次数结束。超时/取消后不再发起请求或提交成功样本，清理计时器、监听和 DOM；迟到回调不得回写本次结果。异步执行能力可验收，不承诺抢占同步死循环或任意代码沙箱。

### MODIFIED
- Requirement: 四源普通查询和表单编码保持输入语义，GBK 搜索使用明确字符集；不可表示字符必须被检测并作为失败反馈，不静默删除或替换。新接口仅承诺验证过的 UTF-8/GBK 路径；旧的其他编码导出不得无声删除，兼容/弃用与未验证范围在说明中显式保留，不假装修好了全编码。
- Requirement: po18x 分页检测已访问地址、章节去重和执行预算，正常索引连续；循环、预算耗尽或后续页失败不作为完整目录成功。首期不提供部分目录成功语义，App 适配沿用既有失败兜底；预算参数需显式记录，默认选择必须覆盖现有冻结目录样本并报告依据。
- Requirement: 录制只在有效操作和样本校验后更新成功记录；异常状态、明确验证页、解码失败或解析器未完成时保护旧样本。解析失败前已取得的响应可作为标明原因的候选保留，不能因源尚未写完而丢失全部调试材料；超时/取消后不允许迟到响应继续写入。候选不冒充成功或自动成为预期。

### Acceptance
#### Scenario: 同一操作三种环境
- GIVEN 冻结场景的原始页面、明确标记真实或合成的动态正文响应及目录分页，以及独立核对的预期请求/关键结果。合成场景验证执行契约，fqsk 真实样本验收独立归 Group。
- WHEN 四源分别通过 App 原生边界替身、本地录制边界和离线回放运行同一源函数。
- THEN 请求构造与解析不复制，成功结果语义一致；Node 提供 DOM，特殊原生能力明确不支持。

#### Scenario: 回放拒绝错误请求
- GIVEN 特殊关键词、已确认 GBK 字节、预期两次正文请求；另有错地址/方法/body、未记录响应及多余请求。
- WHEN 运行源操作。
- THEN 正常场景请求匹配且结果准确，错误场景定位到具体请求并失败；不能通过顺序塞任意 HTML 绕过请求正确性。

#### Scenario: 分页及样本保护
- GIVEN 正常两页、A→A、A→B→A、重复章节、有限预算及第二页失败，并保留旧成功样本。
- WHEN 请求目录或录制异常响应。
- THEN 正常目录连续不重复，异常有限终止且不被称为完整成功，旧样本保持字节不变；诊断保留原因与范围。

#### Scenario: 解析器尚不存在的初始样本
- GIVEN 外部浏览器/已有工具保存的页面和部分已知元数据，源尚未注册或解析器只含 TODO。
- WHEN 导入文件并读取候选，随后在补齐独立请求信息后建立场景；或运行解析失败的初版源。
- THEN 无需先跑通解析即可取得调试材料；导入不联网、不猜缺失信息、不覆盖旧成功样本，解析失败时已取得响应仍可定位。信息不足的请求验证明确不完整。

#### Scenario: 单请求等待、操作截止与主动取消
- GIVEN 永不完成的异步请求、连续请求超过操作截止时间、调用方取消及取消后的迟到响应。
- WHEN 通过统一执行器运行操作。
- THEN 在各自预算/取消路径上返回明确终态，不继续请求、成功保存或迟到回写；DOM、计时器和监听清理。上层 CLI 能据终态非零退出。

## Design
已满足的技术前置：消费仍开放的 runtime-core、artifact-integrity 与 source-layout 当前实现；补修后的 60 文件候选指纹为 `af63a8fb20e000c24ea6cdbf283171e859933ab88689e55313a75bc56932931f`，全量 103 项及类型/构建检查通过，证据见 [source-layout](source-layout.md)。归档不作为实施前置，后续变更以本 Change 的新验证为准，不冒用旧候选结果。

共享执行边界为 core/runtime 的 createRuntime.execute；App 安装器和 Node runSource 调用同一个源操作。Node 只负责独立 happy-dom Document、外部传输、请求/操作预算、取消、请求摘要与资源清理，DOM 通过上下文注入，不安装全局 window/http/cache 或另一套源算法。请求头策略由 core/http 共享，App 继续通过真实 callHandler，Node 只在显式授权时使用 fetch，特殊协议与登录不假装等价。

runSource 默认预算为单请求 10000ms、操作 30000ms、目录 100 页；报告保留实际值。操作计时不随请求重置，取消/超时会中止可控 I/O、停止等待和后续源检查点，忽略迟到结果。对不能中止的传输仅说明停止等待；同步任意代码不受抢占保证。100 页覆盖冻结的一页真实目录与合成续页，并高于该页标示的 6 页；不是在线长目录性能承诺。po18x 额外检测重复 URL、去重章节并拒绝部分成功。

场景格式为版本 1，关联源、操作输入、顺序请求摘要、响应文件/字节、状态、解码字符集及采集时间。请求摘要覆盖实际方法、完整编码 URL/body、规范化头和重定向选项；默认报告不输出这些原值。相同地址的连续响应按顺序消费，缺响应、多请求和未消费响应明确失败，不回退网络。四份 info.scenario.json 是历史 HTML 的显式合成 HTTP 适配，未知原采集信息仍未知，不能称为完整真实网络录制。

samples.ts 负责不依赖源的已有文件导入，以及原始响应的记录/候选保存。初始导入只复制文件，未知信息为 null；操作录制保存 UTF-8 文本，并记录实际解码 charset 和传输 body 字节。所有记录在独立临时目录写完再切换到新的 UUID 目录，不覆盖原 HTML。成功/正常空结果形成记录，解析/HTTP 失败的已取得响应形成带诊断候选；写入失败成为 io，外部取消后不提交成功样本，迟到回调没有写入入口。已知凭据响应头不保存，生成的 recordings/imports 默认忽略，不自动成为预期。

record.ts 只从 testSeeds 获取搜索词、页码及 URL 操作输入，旧搜索 URL/body 模板已从生产定义移除。最小入口为 pnpm source run/import、显式 network/record、预算和 details 选项；pnpm record 保留薄入口，SIGINT 返回非成功。完整非交互生成、verify 汇总与收益实验仍归 authoring-cli。本阶段仅为移除旧运行时消费者，将交互生成器骨架同步到 operations 与明确 implementation.todo；不把它称为完整 authoring-cli。

旧 SourceConfig、app/legacy、全局类型和旧安装分支均删除；alicesw Cookie/缓存由 App 注入，Node 对登录显式 unsupported。GBK/UTF-8 是验证过的编码范围；旧编码标签与导出签名保留但明确拒绝未支持目标/源参数，不静默丢字符。回退必须保持源、核心、生成骨架和 App 安装接口一致。

## Tasks
- [x] 为四源选择冻结场景和独立预期，区分真实/合成/未知；初次保留 fqsk 真实后续响应缺口，后续获单章授权后用真实两响应与浏览器独立摘要补齐该样本验收，证据见本文件新采样小节。
- [x] 实现不依赖解析器的初始文件导入和失败响应候选保留，覆盖未知元数据与不覆盖旧样本。
- [x] 实现统一操作执行服务及必要 DOM/请求环境，支持隔离运行和不支持能力反馈，并提供复用服务的最小非交互入口。
- [x] 实现本地请求等待上限、操作截止和调用方取消，限制迟到结果及写入，并清理异步资源。
- [x] 实现请求感知的离线回放、操作级报告和按需样本读取，禁止网络回退。
- [x] 迁移其余三源，修正编码、不可表示字符和分页行为，移除旧兼容接线。
- [x] 改造 recorder 调用同一操作服务，保护旧样本并记录失败；不自动刷新真实站点。
- [x] 完成请求/结果/副作用和跨环境对照，记录剩余旧编码导出的兼容范围。

## Verify
### Prior evidence
前序离线探针中 A&B+C#D 在 alicesw/69xku 的搜索字段变为 A，po18x/fqsk 保持完整；po18x 循环探针在第五次请求主动中止后返回 []。编码反例：é/windows-1252 得空数组，A/utf-16le 仅一个字节，A🙂B/gbk 变为 AB；已知 GBK 我的得到 CE D2 B5 C4。都是旧实现反例，未运行新 runner 或在线录制。

### Required
- [x] 四源定向 vitest 与 pnpm test；预期独立于执行器，关键回放用例不因缺样本静默跳过。
- [x] 核心/环境类型检查及变更 TS/JS 定向 eslint；桥接或迁移触及装配后 pnpm build 并核对四源。
- [x] 真实源函数＋外部请求替身，覆盖正确/错误方法、URL/body、重复请求、缺响应和操作间污染。
- [x] 在临时目录注入网络/文件故障，验证导入不要求源存在、未知字段不伪造、解析失败有候选；异常录制非成功、旧 fixture 摘要不变、报告脱敏。
- [x] 控制必要的时钟/网络边界，覆盖永不完成请求、操作截止、主动取消及迟到响应；检查有限返回、资源清理、无后续请求和无迟到文件写入。
- [x] 通过实际 HTML 的 App 公开入口复跑关键请求和失败反例，不能用 Node runner 通过替代原生适配验证。

### Implementation evidence — 2026-10-26
- 基线为 HEAD 71077dd3e36622852cacad6583893bb1177f5506 上既有未提交工作；已满足的技术前置移到 Design，完成的 Change 和 Group 均保持开放。初次实现输入 SHA-256 为 2db14dd5d2a448315b8398426cf7ad5111bc7baefb080fdc38dd025ed4842af2，已由下述 P2 修复候选更新：src、scripts、tests 及 .gitignore、package.json、pnpm-lock.yaml、三份 tsconfig、qysg.config.ts、eslint.config.js、vitest.config.ts 共 70 文件按路径排序，用路径/NUL/字节/NUL 计算。文档不计入实现指纹。
- Node.js 24.22.1、pnpm 11.4.0。最终 pnpm test 为 11 文件、154 通过、0 跳过：源 33、App/桥接 35、构建 37、生成/旧命令 4、操作/预算 31、样本保护 8、操作 CLI 6。四源均有真实源逻辑、请求感知回放与独立字段/请求预期；旧 HTML 配合合成 200 和人工请求预期，不冒充完整采集。核心回归缺样本会失败，不再静默跳过。
- pnpm typecheck:runtime 对 core/app/全部四源和定义负例 strict 检查通过，pnpm typecheck:tools 与 pnpm lint 通过。工具类型检查仍沿用基础非 strict，运行时测试不宣称全部完成类型检查。初轮迁移暴露过安装器签名/括号、旧接口编译负例和 mock 调用签名问题，已修正，没有放宽类型检查。完整测试曾因共享 fixture 的 URL 定位变成 /tests/fixtures 而 10 失败；改回 Node fileURLToPath/目录定位后 fqsk 18 项及全量 154 项通过，未减少断言或跳过。lint 的声明/格式及大写测试标题问题也已修正。
- 请求/结果验证包括四源特殊关键词的实际 URL/body、已确认 GBK CE D2 B5 C4、不可表示字符及旧未支持编码明确失败、方法/地址/body/缺响应/多余响应/同 URL 顺序。fqsk 动态两请求使用明确合成入口与后续响应，验证第二请求及 Referer；真实入口加合成正文的历史回归继续保留，真实后续响应仍缺。po18x 正常两页、重复章节、A→A、A→B→A、页数预算及第二页 503 均通过，目录索引连续且异常不作为部分成功。
- 单请求永不完成、独立操作截止、连续请求不重置截止、主动取消和迟到响应均经过实际执行器；检查终态/预算、无后续请求、无迟到写盘、计时器及调用方监听清理。并发操作分别持有不同 Document，未改全局 document/http。Node 对登录、特殊协议和未授权网络明确 unsupported；不声明原生或不合作请求实际中止。
- 样本在临时目录验证无源导入、已知/未知信息、无网络、旧成功文件摘要不变、503/验证页/解析未完成保留候选、凭据响应头剔除、GBK 解码及原字节、非法网络/场景 UTF-8 拒绝。文件目录故障与真实子进程中响应已写后注入 manifest 写入失败均非成功，旧文件保留，临时目录清理；网络拒绝不生成假成功记录。
- 实际 scripts/source.ts 进程关闭 stdin 后可运行四份仓库详情场景和导入已有页面；stdout 为版本化摘要 JSON。缺网络授权、缺场景、无效参数非零退出；超时后的迟到 fetch 替身不写成功记录，真实 SIGINT 在请求开始后得到 cancelled 和退出码 130。pnpm --silent source 的真实离线命令也返回成功摘要；没有访问真实站点或调用模型 API。
- 全量测试结束后 pnpm build 成功，独立核对 4 HTML、4 单源 JSON、all.json；五份 JSON 与前一候选解析值逐字段相同。实际 dist 四源就绪/帮助/详情通过真实安装器与桥接，仅替换 callHandler。App HTML 回归另核对迁移三源特殊关键词、503/null、po18x 编码/循环失败与 alicesw Cookie/缓存登录；既有 fqsk 动态/失败回归保留。独立 esbuild 复建与最终内联脚本一致，metafile 无 src/node、tests、node_modules 输入或外部 import、无未解析别名。
- 与实施前快照逐项对照，原 20 个 HTML fixture 字节不变；仅增加 4 份明确标记为合成适配的详情场景。依赖、锁文件和 RSP 受管 Entry 字节未变，没有安装软件、加入依赖、暂存、提交或归档。当前事实写回 design、CONTEXT、AGENTS、guide 和 README；旧候选历史证据保留，后续能力不冒用其复审结论。
- 最终固定版本 RSP check --json 通过，5 份 Change、0 错误、0 警告；status 确认全部子 Change 为 open，operation-replay 为 14/14（8 项任务、6 项验证），authoring-cli 为 0/11、Group 集成项为 0/7。git diff --check 通过，新增实现/规划文件无行尾空白，11 份当前导航/规划文档的本地链接目标均存在；原始参考资料中的既有空白保留。再次计算 70 文件指纹与上列候选一致，暂存区为空，HEAD 未改变。

### P2 correction evidence — 2026-10-26
- 两项 review 结论均为 accepted，并按用户授权修复：po18x 的 200 验证页曾被 find 当作 empty 并保存为 recording；迁移源部分结果仅有非空断言，review 临时副本将 69xku 搜索/发现的 bookUrl 全改为主页后，相关 68 项仍通过。保留以上失败事实，不以初次实现的 154 项通过证明这两项已覆盖。
- 生产改动仅 src/sources/po18x.ts 两处结构检查：分类页接受已知 branch_menu/类目条目，排行页接受 branch_menu/articlegeneral；无预期结构时报告 parse/find.list，有效结构下的空列表仍为 empty。没有新增通用验证器、依赖或第二份解析流程；录制、回放与 App 继续调用同一源函数。
- 新增分类/排行的录制及正式 HTML 反例，先在生产修复前运行五文件定向测试，实际得到 56 通过、4 失败：Node 仍返回 empty，App 缺少诊断日志，均为本次缺陷而非环境失败。两处修复后同一命令 60 项全部通过。录制回归核对失败 candidate、成功空结果 recording、manifest 状态、原始响应、落盘场景的回放诊断及旧成功文件不变；App 回归核对两类页面均返回兼容的 '[]'，仅无效页面产生 parse/find.list 日志。
- tests/sources/{69xku,alicesw,po18x}.test.ts 从冻结 HTML 的标题、作者、href 和正文片段独立核对，固定搜索/发现首项、目录首章及关键正文；保留已有通用结构检查。临时副本分别把三源搜索/发现的 bookUrl 改成站点主页，69xku 与 alicesw 各 2 项、po18x 含合成排行共 3 项按预期失败，证明新断言能拦住 review 反例；变异仅在副本执行并已清理。
- 最终 pnpm test 的 JSON 报告为 11 文件、159 通过、0 失败、0 跳过：源 34、App/桥接 37、构建 37、生成/旧命令 4、操作/预算 31、样本保护 10、操作 CLI 6。pnpm typecheck:runtime、pnpm typecheck:tools 和六个变更 TS 文件的定向 ESLint 均通过；两套类型检查原有范围与严格度未改变。
- pnpm build 成功，实际 dist 为 4 HTML、4 单源 JSON 和 all.json，五份 JSON 解析值与本轮修复前逐字段相同。实际四源 HTML 的初始化/帮助/详情，以及 po18x 分类/排行的无效页和有效空列表均通过真实安装器和桥接，仅替代 callHandler；独立 esbuild 内存复建与四份内联脚本一致，metafile 无 Node 工具、测试、node_modules 输入或外部 import。po18x HTML 为 18608→18735 bytes、内联 JS 为 18328→18455 bytes；另三源字节数不变。本轮未重测加载时延，不沿用旧时延为新候选结论。
- 当前 70 文件实现输入 SHA-256 为 30b06b145e20b33d3a531448e7711148e03bff51361c9a8d0b03ec405b6e5200，算法同初次记录；仅一个源文件和五个测试文件变化，原 20 个 HTML fixture、依赖和锁文件字节未变。未刷新真实站点、暂存、提交或归档；这是实施自检结果，未据此声明独立复审通过。
- 固定版本 RSP check --json 为 0 错误、0 警告；status 确认五个子 Change 仍为 open，operation-replay 为 14/14、authoring-cli 为 0/11、Group 为 0/7。git diff --check 通过，暂存区为空，HEAD 仍为 71077dd3e36622852cacad6583893bb1177f5506。
- 剩余缺口不变：fqsk 真实后续响应、po18x 整本真实分页链、在线站点与 App 实机仍未验收；新增排行、空列表和验证页反例明确使用合成 HTML，不能作为真实排行页采集或全部验证页识别的证明。authoring-cli 和 Group 集成条件保持未完成，所有 Change 保持开放。

### fqsk live sample evidence — 2026-10-26
- 用户仅授权 fqsk 一个公开章节的定向联网采样、本地验收与失败/缺口记录，不提交、不归档。本轮基线为既有未提交的 72 文件 ffda9e5a75308e921a72c7af08c44e0ef145fcca55541ec40c2693b7bf6b3aad 候选；HEAD 为 71077dd3e36622852cacad6583893bb1177f5506。其他源、整本与 App 实机未扩大授权，前述未联网记录保持为当时事实。
- 实际运行 pnpm --silent source record fqsk content，使用现有种子 read-462749.html、--network、专用 outdir、10000ms 请求及 30000ms 操作预算。首次录制退出 0：入口与由其提取参数的 _getcontent.php 后续请求均为 HTTP 200，后者携带 Referer；实际 UTF-8 响应分别于 2026-10-26T06:16:32.047Z 与 06:16:32.661Z 捕获，为 19077/14457 bytes，没有传输失败或联网重试。请求匹配指纹、状态、字符集、时间与原始响应保留，不在报告复制参数值或正文。
- 原始录制、stdout/stderr、浏览器预期、初次独立核对失败和回归报告保留在 tests/fixtures/fqsk/recordings/single-chapter-twvcap80/（默认 Git 忽略），原录制子目录为 recording-5c534edb-47d8-4552-a0fd-3f5452db07ed。正式新增 content-live-entry.html、content-live-response.html、content-live.scenario.json 和 content-live.expected.json；两份 HTML 与原录制逐字节相同，场景仅更换响应文件路径，保留 recorded 来源及实际请求/响应信息。旧 20 份 HTML fixture 字节未变。
- 独立预期来自同一章节实际浏览器的 chapter_content 可访问文本，观察时间为 2026-10-26T06:20:15.184Z；移除站点前导标记与全部空白后为 4314 字符、22 段，SHA-256 为 4a7a454b7f9d22a46ca5c4162c02f54ab3acd6db3c68506bdf8d4a6af58e8919。另用 Python 标准库 HTMLParser 处理冻结响应、排除 script/style 与 aria-hidden 子树，得到相同摘要。预期未取自源解析器输出，也未为修复调整。
- 首次录制虽为 success，独立核对却失败：正文为 4381 字符、SHA-256 为 5f5a30c0e2ec74cb0b8179fbb0592689efdb755c5e2662ca5a8ac8c0d86a9d53。真实响应有 10 个 aria-hidden="true" 的透明零尺寸节点，样式为 position:absolute;opacity:0;height:0;width:0;overflow:hidden;，共夹入 67 个干扰字符，原 extractContent 将其纳入正文。local-replay-check.json 保留该不匹配，不把录制 success 当作语义通过。
- 生产修复仅在 fqsk 动态响应解析后移除 aria-hidden="true" 子树，再使用原正文提取；不改 core、静态 fallback、App 契约或依赖，不增加 CSS 可见性引擎或随机 class 规则。源测试使用真实 HTTP/桥接封装，仅替代 native callHandler；正式 HTML 测试执行实际构建入口，用严格回放传输消费两次请求。两者均核对独立正文长度、整体摘要与 22 个 CRLF 段落。
- RED/GREEN：最终两项新增回归在修复前实测均失败（4381 != 4314），筛选时其余 52 项未执行；修复后同两文件完整 54 项通过、0 跳过。回归接线初期曾误将 Node loadScenario 引入 happy-dom 源测试，出现 URL scheme file 的环境错误；已按归属调整测试，未放宽环境或产品路径服务。该接线失败单独保留为 test-setup-failure.json，不计为产品 RED；regression-before-fix.json 保留有效 RED。tests/node/run.test.ts 最终与本轮基线逐字节相同。
- 最终 pnpm test 的 JSON 报告为 12 文件、175 通过、0 失败、0 跳过、0 todo；pnpm typecheck:runtime、pnpm typecheck:tools、三个变更 TS 文件的定向 ESLint 与 pnpm lint 均通过。真实 CLI 离线 replay 退出 0；pnpm --silent source verify fqsk 退出 0、stderr 为空，7 类检查通过，源测试 19 项，默认发现 content-live 和 info，分别严格消费 2/1 个响应。失败和成功报告均在上述本地记录目录保留。
- 正式构建使用专用临时 --outdir，得到 4 HTML、4 单源 JSON 和 all.json；五份 JSON 与采样前解析值相同，默认 dist 的内容、inode、mtime 未变。另三源内联 JS 逐字节不变，fqsk 为 18104→18189 bytes（+85）。本轮未测真实 WebView 加载时延，既有 Node/工具隔离边界未改变。
- 本轮永久实现变化仅 src/sources/fqsk.ts、tests/sources/fqsk.test.ts、tests/app/entry.test.ts 及四份正式 fixture。最终实现输入共 76 文件，SHA-256 为 c73e23196fc526253be5886a4eaa6e41c92a956c5f638df4ccf2116ad865a3bb，沿用路径排序及路径/NUL/字节/NUL 算法；包含正式 fixture，排除生成的 recordings/imports（旧基线无此类文件，旧 72 文件指纹不受影响）。配置、依赖、锁文件及其他源实现与采样前相同；RSP/guide 的文档写回不计入实现输入指纹。
- Group 的 fqsk 真实动态样本条件据真实响应、独立预期、回放及正式 HTML 结果勾选，当前为 6/7，五个 Change 保持 open。design/guide 同步当前样本与默认验证范围，无需新增 ADR。这只证明该公开章节的冻结样本和本地 App 出口；其他章节、站点长期在线、po18x 整本真实分页链、App 实机及 AI 轮次/耗时收益仍未验收。本节为实施自检，不声明独立复审通过。
- 固定版本 npx --offline -y @oevery/rsp@4.0.0 check --json 通过，5 份 Change、0 错误、0 警告；status --json 确认五个子 Change 全部 open、Group 为 6/7 且 readyToClose=false。git diff --check 通过，暂存区为空，HEAD 未变；未提交、归档或更新默认 dist。

### Bundle / load comparison
以下对照属于初次实现候选；P2 修复和本次采样的体积见各自证据小节，加载时延未重测。

同一 Node 进程交替加载实施前冻结 dist 和本候选，预热各 10 次、各测 100 次；计时包括 vm context、脚本编译与装配，callHandler 为 null 替身，不执行网络/DOM 解析。JS 按内联脚本 trim 后的 UTF-8 字节统计；HTML 含构建时间。数据有调度/GC 噪声，不替代真实 WebView 测量或承诺性能全面改善。po18x 已不再在 testSeeds 元数据阶段构建 GBK 表，表延迟到实际搜索编码时创建。

| 源 | HTML 旧→新 bytes | JS 旧→新 bytes | Node median 旧→新 ms | p95 旧→新 ms |
| --- | ---: | ---: | ---: | ---: |
| 69xku | 15513→15728 | 15244→15459 | 0.218→0.214 | 0.291→0.271 |
| alicesw | 17660→18034 | 17381→17755 | 0.182→0.179 | 0.292→0.260 |
| fqsk | 17546→18380 | 17270→18104 | 0.176→0.175 | 0.275→0.234 |
| po18x | 18001→18608 | 17721→18328 | 6.998→0.221 | 15.537→0.305 |

### Limits
样本回放证明给定输入下行为，不证明站点持续可用或 WebView 登录。Node fetch 与原生特殊协议并不等价，停止等待不等于原生请求已取消。导入已有文件不是联网采集；新的外部采样需具体授权。本次 fqsk 单章已补齐真实后续响应与独立预期，其他章节与 App 实机仍未验收。po18x 也没有整本真实分页链，本地分页反例明确使用合成页面。非交互生成/verify 编排及隔离新增/修复任务见 authoring-cli；AI 轮次/耗时收益未实测，不据命令通过宣称效率已改善。

后续生成/验证编排和隔离任务已由 [authoring-cli](authoring-cli.md) 完成；本文件保留各次候选、测试与体积证据，当前组合候选和集成状态见 [Group Brief](00-brief.md)。真实采样仅限上述 fqsk 单章，设备与 AI 收益的未验证范围继续保留。

## Blockers
None
