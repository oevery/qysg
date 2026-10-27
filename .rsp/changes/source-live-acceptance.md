---
kind: feature
summary: 补齐三源真实请求链与独立预期，将四源已有实录纳入默认回归，保留认证、在线与设备验收边界。
---

# Change: source-live-acceptance

## Proposal
用户以“实施”授权将 fqsk 已验证的外部采样→材料整理→本地验收流程推广到另外三个现有源。为每源选一本公开可读书，采集一次搜索、详情、目录、一个公开章节及一个发现页；额外关注 69xku POST 搜索/限流、po18x GBK 搜索与真实完整分页目录、alicesw 认证交接。目标是可追溯的站点证据和源/App HTML 对照，不以历史页面或合成 HTTP 元数据替代真实采样。

按 69xku→po18x→alicesw 顺序执行，可取得材料先验收，站点/认证受阻不阻塞其他源。必要时修复材料揭示的实际解析问题，或为已有独立观察补最小正文规范化支持；不引入通用断言 DSL、浏览器平台、自动登录或验证码绕过，不整本抓取正文、不购买权限、不安装新工具/浏览器。原始敏感材料留本机，正式样本先脱敏。保持已有 Change 开放，不提交、归档、发布或部署；App 真机仍由人工验收。

2026-10-27 用户进一步授权把已有真实材料整理为正式 fixture，接入四源默认回归并补齐独立断言，完成验证和 review；不重新采样、不提交、不归档。本轮延续本 Change，补齐前阶段定向验收与默认回归之间的缺口，不把原采样成功改称新增实机结果。

## Spec
### ADDED
- Requirement: 三源分别具备真实请求/响应、页面独立观察、操作输入及材料摘要；浏览器与 App 请求差异、转换和未知字段明确记录，不从源结果反推答案。
- Requirement: 正文独立预期在源执行前固定；只增加真实材料支持的规范化规则，冻结与严格验证对未知规则继续 incomplete，不把 fqsk 协议标记规则静默套给其他源。默认 verify 保留既有本地检查语义并报告 unsupported。搜索/详情/目录/发现使用独立确认字段与链接断言，不强制纳入正文预期格式。
- Requirement: po18x 选择页数可控的目录，完整分页链才称为目录通过；部分分页、预算或认证阻塞保持未完成，不能改成无下一页而通过。
- Requirement: 遇到登录或验证码时保留已取得材料、实际失败和人工交接点；浏览器已登录不等于 App Cookie/登录支持。站点不可达与解析失败分别报告，不以旧 fixture 填补新的真实采样缺口。
- Requirement: 沿现有 core/app/sources/node 边界、唯一执行器及 App 消费契约；默认 dist 和历史材料不被覆盖，离线通过不升级为真实 App 验收。
- Requirement: 将已有三源五操作实录和 fqsk 真实章节整理到正式 fixture 目录，默认源测试与正式 HTML 测试执行同一场景；正文核对既有独立预期，其他操作核对从页面材料独立确认的书名、链接及完整目录的全部有序标题与链接，不从源结果生成答案。
- Requirement: 保留响应字节、文件编码、来源和已知采集时间，剔除正式回归不需要的凭据及传输遥测；原始材料和历史 fixture 保持不变。没有实际请求材料的操作保留历史/合成标记，故障与特殊分支的必要合成反例继续保留。

### Acceptance
#### Scenario: 三源真实材料各自验收
- GIVEN 69xku、po18x、alicesw 的定向浏览器采样及独立页面观察。
- WHEN 导入、固定场景、回放并通过正式 HTML 检查。
- THEN 可用操作核对独立事实；正文走严格证据验证，失败或缺材料的源/操作分别保留未完成，不把一个源的通过推广到其他源。

#### Scenario: 错误预期与站点受阻不会假通过
- GIVEN 不匹配的正文预期、未知规范化规则、缺失后续页或认证阻塞材料。
- WHEN 冻结或验证。
- THEN 错误预期失败，未知规则和缺材料 incomplete；失败记录保留，原始响应、独立预期及既有样本不为跑通而重写。

## Design
消费已实现的 [source-fixture-evidence](source-fixture-evidence.md) 和项目级 Playwright MCP 配置，复用已缓存 @playwright/mcp@0.0.83、本机 Chrome 及独立会话。当前宿主工具列表未暴露 MCP 时，可用标准 stdio 协议调用同一服务，但该结果不证明宿主工具注册完成。采样和临时整理脚本留在已忽略 tests/fixtures/imports/playwright/ 与本机临时目录，不进入运行时。

以现有种子为入口，浏览器页面链接决定可访问的同一本书和公开章，不猜测不存在的地址。搜索按页面实际表单操作并保存请求体；限流不通过高频重复请求人为制造。目录最多采 10 页，必要时选择更短目录；未取得末页的链不标为完整。人工认证需要用户接管时请求交接，同时继续其他独立工作。

src/node/evidence.ts 继续拥有独立正文核对，verify 组合 Node 与正式 HTML；新增固定 trim-lines-preserve-whitespace，保留词间空格和正文同名协议文本，fqsk 原规则不变，不扩展表达式或插件系统。其他操作以隔离验收脚本断言独立观察，再由正式 HTML 对照核对同一结果。

69xku 真实原响应的 rtext 为空，正文位于已确认的 encoded/decodeBase64Utf8 脚本格式中。源从原响应读取数据，在本源内解码 Base64 并严格验证 UTF-8，再经同一 ctx.parsePage 清理和解析；不执行脚本，不新增原生 handler、atob 或 Node 依赖，保留静态页路径。POST 搜索移除当前真实表单不含的 searchtype 字段，同步现有独立请求预期；这解决实录指纹失配，不宣称站点必然拒绝旧字段。

稳定事实更新 [guide](../../guide.md#agent-材料清单与-fixture-冻结) 和 [design](../specs/design.md)，结果集中在本 Change；CONTEXT 补导航，不改旧 Group 的 6/7 或设备项。前阶段新采样及其冻结文件留在忽略目录，仅用于显式验收；本轮按新增授权将必要副本整理到正式目录，接入默认回归，原始采样历史继续留在本地。

默认回归继续使用现有场景加载、请求匹配和正文证据检查；非正文断言复用已有独立 observations，不扩展生产断言 DSL。三源分别覆盖 search/info/chapter/content/find，po18x 保留全部 9 页；fqsk 在原真实章节之外纳入另一个已采样章节，其余操作缺少完整实录，不升级来源。源测试检查独立语义，正式 HTML 在真实原生桥接边界替身上复跑同一场景并核对相同独立事实。默认 verify 自动发现新增顶层场景；非正文仍不冒充正文证据，--require-evidence 的适用边界不变。

## Tasks
- [x] 69xku：取得五类操作实录与独立预期，修复动态正文并对齐搜索请求，未通过高频请求制造限流。
- [x] po18x：取得实际 GBK 搜索、9 页完整目录及公开正文，导航和页面观察失败保留。
- [x] alicesw：取得公开五类操作实录并完成本地验收，保留未登录、搜索按钮超时及认证未执行范围。
- [x] 新增保留词间空格的固定正文规范化与 69xku 已确认的数据解析，补齐有效回归。
- [x] 完成适用验证与稳定说明写回，逐源记录范围，并核对旧工作区及默认产物保护。
- [x] 将已有实录整理为正式 fixture，保留来源/摘要/编码与独立观察，原始材料及旧 fixture 不变。
- [x] 接入四源默认源测试和正式 HTML 回归，核对正文、书名/链接、po18x 完整目录顺序，保留必要合成反例。
- [x] 完成离线验证、固定范围 review 及当前覆盖说明写回，不扩大为重新采样或设备验收。

## Verify
### Required
- [x] 69xku 的实际请求/响应及独立关键字段通过回放与正式 HTML 核对，正文严格证据通过。
- [x] po18x 的实际 GBK 搜索、完整目录链和正文独立预期通过对应本地验收。
- [x] alicesw 的公开阅读链路通过本地验收，认证前提与未执行范围有真实记录。
- [x] 必要实现变动的回归、两套类型检查、定向/全量 ESLint 与全量测试通过；未改动边界复用适用证据。
- [x] RSP check、文档链接、git diff --check、默认 dist/既有样本及非本任务输入保护核对通过，失败与缺口保留。
- [x] 正式副本响应字节与原材料逐项一致，已有正文语义预期不变，正式元数据不携带已知凭据或无关遥测。
- [x] 四源默认源/App 测试和默认 verify 实际消费正式场景；正文严格证据、非正文独立断言及必要失败反例均通过。
- [x] 全量测试、两套类型检查、变更 TS 定向 ESLint、隔离构建及产物核对通过，固定范围 review 无未解决问题。

### Limits
App 平台初始化、真实原生网络、Cookie 同步和四源真机阅读仍属人工验收；本 Change 不代勾旧 Group。登录或验证码无法自动完成时，保持相应成功验收项未勾选，不把尝试完成当作验收通过。

### Outcome evidence — 2026-10-26 / 2026-10-27
本节保留前阶段定向采样验收；其中“材料留在忽略目录”的范围由下方 Default regression evidence 的新增正式副本与默认回归结果补充，不表示本轮仍未接入。

采样开始于 2026-10-26，最终检查与交接完成于 2026-10-27（Asia/Shanghai）；材料目录保留开始日期，逐项工具时间使用实际 UTC 记录。

原始 MCP 调用、网络详情/响应体、可访问性快照、DOM、预期和失败候选位于 tests/fixtures/imports/playwright/three-source-20261026/<源>/；临时采样、独立核对脚本及实施前快照位于 /var/folders/mh/vh6mkhdd3t3b_j9nzfbhrc300000gn/T/qysg-three-source-jb63648i。复用项目固定 MCP 与独立 Chrome，使用标准 stdio 协议，宿主会话未暴露专用工具的限制没有隐藏。未安装新依赖、浏览器或改变全局配置。

| 源 | 实际验收操作 | 完整目录 | 正文独立预期 |
| --- | --- | --- | --- |
| 69xku | 搜索、详情、目录、正文、发现 | 1 页 / 563 章 | 40 段 / 1663 规范化字符 |
| po18x | GBK POST 搜索、详情、目录、正文、发现 | 9 页 / 178 章 | 1 段 / 3112 规范化字符 |
| alicesw | 搜索、详情、目录、正文、发现 | 1 页 / 92 章 | 469 段 / 16677 规范化字符 |

正文预期均在首次源执行前固定：69xku 和 alicesw 的 AX 段落逐项与 DOM 核对；po18x 的首个直接正文 p 与 AX 文本核对，DOM 观察保留换行边界，后续导航列表明确排除。正文摘要分别为 81bda2f3fcc9d1cb66e9ac654bc0260acb8fe0038a9178518a16b3628c67bf79、d24fedf4946fbd5d094cd1b0d5c876a44f41059554c92fd009408d4538c9e13b、96883011271ab2c4c8c188569c6741a31397ac2747928a0d7fe287f780333e9b。这些预期没有随源修复重写，冻结响应与实录字节相同。HTTP charset 与文件 UTF-8 编码分开记录；capturedAt 是响应体导出完成时间，不冒充网络到达时间。浏览器传输头与 App 默认头的规范化有记录，不证明原生在线请求等价。

prepared/observations.json 与 acceptance.json 记录非正文独立断言：详情书名/目录地址、目录全量有序链接、搜索/发现首项书名及地址。po18x 原“我的”搜索的完整 POST 响应有 3195 条结果，GBK 请求体由浏览器实际表单取得；快照早于 body 渲染，结果字段由独立 Python HTMLParser 核对完整 HTTP HTML，而非从源输出生成。alicesw 的原观察误将十条搜索链接的连续 1..10 显示序号计入书名，独立 DOM 顺序审计后才移除界面序号；原观察和拒绝结果分别保留在 observations-before-order-audit.json、acceptance-before-order-audit.json，正文预期未变。

各源 cli-results.json 中 import、preview、freeze、五场景 verify-all 和单正文 verify-content 均退出 0，stderr 为空。verify-all 覆盖全部五操作的正式 HTML；单正文 --require-evidence 分别为 requests=complete、expected/appExpected=passed、missing=[]，live/device 仍为 not-run。非正文没有被套入正文断言格式，也没有因缺正文预期被暗中排除。69xku 最终 ctx.parsePage 版本再执行 verify-content-final-parse.stdout.json，实际正文与正式 HTML 同时通过。

新增回归先在未支持实现上取得有效 RED：普通正文规则的冻结不完整、69xku 动态正文 parse/content.text 失败；报告 plain-red.json、69xku-content-red.json。最终全量 pnpm test --maxWorkers=2 为 13 文件、193 通过、0 失败/跳过/todo，最终报告 full-tests-final-parse.json。新回归保护普通正文中的词间空格和协议同名文本，错误预期在 Node/正式 HTML 两处均失败，未知规则在严格检查下 incomplete；69xku 覆盖不执行脚本的有效 UTF-8 数据、无效 Base64/UTF-8 以及原静态正文。两套类型检查由最终 verify 实际执行；全量 lint 和最终变更 TS 定向 lint 通过。首轮全量 191 通过、2 失败来自旧 searchtype 参数断言，现有 App 特殊关键词与 Node 失配回归同步实录字段后完整通过，没有放宽特殊字符、方法、URL 或 body 检查。

其他失败和边界保留：po18x 首章默认导航及后续工具等待超时，改用有预算的 commit/DOM 等待取得同一已观察链接，未伪造响应；后续窄查询的按键等待失败未作为通过材料。alicesw 初始搜索输入名/按钮操作未完成，按已知站点搜索 URL 的真实导航取得结果；不将按钮超时误报为解析器失败。临时普通正文测试曾错误要求默认 verify 对 unsupported 非零，已改用 --require-evidence，默认语义未变。旧默认 dist 的 fqsk 与候选相差此前已存在的 85 bytes，错误的“其他源必定逐字节相同”临时断言被拒绝后，按源码基线核实并保留 candidate-check-attempts.json；本轮未改 fqsk 源。

专用构建 app-acceptance 有四份 HTML、五份 JSON，清单 app-acceptance.manifest.json 绑定本地候选摘要；默认 dist 不被覆盖，JSON 解析值与其相同、仍引用配置的 BASE_URL，未部署。最终候选使用条件和人工步骤在同目录 device-handoff.md；直接导入 JSON 不能证明加载了新 HTML。新实录保持忽略，不自动扩展默认 CI；当前只验证每源一本书的公开操作，未主动触发 69xku 限流，未进行账号登录、验证码、App 原生网络/Cookie 或真机阅读，亦未测量 AI 收益。

最终范围核对仅新增本 Change/Focus，修改 Node 独立预期、69xku、其相关回归及 guide/design/CONTEXT；其他 153 项基线输入中的非本任务文件、依赖/锁文件、旧样本与旧 RSP 记录保持不变。默认 dist 的内容、inode/mtime、全局配置、HEAD 和空暂存区与实施前一致。四源候选中 69xku 内联 JS 相对历史 dist 为 15461→16320 bytes，alicesw/po18x 不变，fqsk 的既有 +85 bytes 不归因于本轮。固定版本 RSP check 为 7 个 Change、0 错误/警告，56 个本地链接/锚点及 git diff --check 通过；最终全量和定向 ESLint 通过。结果见 scope-comparison.json、acceptance-summary.json 与 document-check.json。Change 为 10/10 并保持开放，旧 Group 仍为 6/7，不提交、不归档。

### Default regression evidence — 2026-10-27
本轮只整理已有材料，没有启动浏览器、重新采样、修改生产源/运行时/构建实现或新增依赖。将三源五操作场景及 fqsk read-462751.html 的既有实录整理到 tests/fixtures/<id>/：新增 16 个场景、25 份响应（1591483 bytes）、4 份正文预期与 3 份独立 observations，共 48 个正式 fixture 文件。连同原 fqsk content-live，默认真实回归覆盖 17 个场景；三源各五操作，fqsk 为两个真实正文，不将其余历史操作升级为 recorded。

新增响应与原材料逐项 SHA-256 相同，正文语义摘要、字符数、段数、观察方法与时间均不变，仅重映射响应文件名。非正文观察复制自独立页面材料整理的 observations，保留源文件摘要与关联；原始观察采集于源首次执行前，但 alicesw 搜索书名在首次验收失败后才经独立 DOM 序号审计修正，不把最终版本统称为源执行前固定。审计未记录具体时间，不补造时间戳，原失败与审计仍保留。场景记录正式响应及观察摘要、来源、文件编码与原采集时间。场景元数据只保留 content-type 响应头并省略冗余 Base64 body，原始传输元数据仍留在本机材料中；新增场景已知凭据头和其他遥测头计数均为 0。旧正式 fixture 不覆盖。

首次接入时，tests/sources/recorded.ts 为四源默认测试和正式 HTML 测试提供显式场景清单及独立断言。非正文核对搜索/发现首项书名与链接、详情书名与书籍/目录地址、完整有序目录链接及首章标题，目录索引连续；po18x 实际消费全部 9 页和 178 章。该版本遗漏后续目录标题断言，修复见下方 Finding correction evidence。正文继续使用既有独立预期检查。源测试经 runSource，正式 HTML 测试经实际构建产物与真实桥接封装，只替代原生 callHandler 网络边界，二者分别核对独立事实，不互相生成答案。历史样本及超时、503、取消、循环、编码和验证页等合成反例保留。

最终 pnpm test --maxWorkers=2 为 13 文件、227 通过、0 失败/跳过/todo，报告 tests-final.json。首轮 225 通过、2 失败来自旧证据测试的假设：fqsk 默认场景仍为 2 个，以及篡改正式预期后源测试仍会通过。已改为断言实际三个场景，并为错误预期使用独立 tampered 场景副本，保持默认源测试真实运行和通过，仍验证 Node/正式 HTML 的独立预期拒绝能力，没有关闭断言或过滤新增真实用例。初次接线时 fqsk 的 happy-dom 全局 URL 与 Node 场景路径不兼容，改为 Node 测试环境并显式注入自有 DOM，保留真实 Http/原生边界检查。

四源默认 source verify 均 passed：三源分别 6 个场景（5 recorded + 1 历史适配），fqsk 为 3 个（2 recorded + 1 历史适配）；源测试分别为 69xku 13、po18x 11、alicesw 10、fqsk 21 项，均无失败/跳过。四次显式正文 --require-evidence 均 passed，fqsk 同时选择两个真实章节；expected/appExpected 为 passed，live/device 仍为 not-run。非正文独立事实由源与正式 HTML 测试负责，没有扩展正文证据协议或宣称默认整源严格证据通过。

在隔离副本中仅筛选新增真实用例，原样 34 项通过；随后将 69xku/alicesw 搜索和发现的 bookUrl 改为主页、让 po18x 请求完全部页后仅返回前 20 章、删除 fqsk 的隐藏节点清理。Node 与正式 HTML 分别拦截 7 项，共 14 项预期失败；其余 20 项仍通过，表明测试能观察链接、完整目录和正文语义退化，而不只校验请求完成。原变异报告保留；汇总脚本最初未识别 Vitest 插值标题的引号，按既有报告修正统计，没有重跑或改动真实工作区。

两套类型检查、7 份变更 TS 的定向 ESLint、全量 lint 通过；隔离 pnpm build 生成 4 HTML、4 单源 JSON 与一致的 all.json。默认 dist 的内容、inode/mtime 保持不变，HEAD 与空暂存区未变。实施前快照与本轮报告位于 /var/folders/mh/vh6mkhdd3t3b_j9nzfbhrc300000gn/T/qysg-fixture-regression-SBrLH4；scope-summary.json 核对 155 个既有输入中仅 10 个授权文件变化，其余 145 个（包括生产代码、旧 fixture、依赖和其他 Change）未变，新增文件仅为 48 个 fixture 和一个测试辅助文件。guide、design 和 CONTEXT 写回当前默认范围，Group 保持 6/7，设备、账号认证及站点当前在线状态未验收。

固定范围 review 以本轮实施前快照为比较点，覆盖 59 个新增/修改文件：正式材料的来源与字节/语义预期关联、测试辅助文件及四源/HTML/证据测试、四份当前文档。实际入口链为源测试→runSource→createRuntime，以及构建脚本→正式 HTML→App 安装器/Http→原生边界回放；两条链均核对独立事实，不依赖 imports 或临时脚本。复查默认发现、完整目录、文件缺失、历史/合成来源、错误预期拒绝、fqsk DOM 注入/清理和范围说明，复用本轮适用检查及变异结果。文档将“第二章”歧义改为“另一个已采样章节”，不推断实际章序；60 个本地链接/锚点检查通过。code/document 判断为 clean，没有未解决可行动问题；这是本会话主 Agent 的只读复审，不声明来自另一独立 worker。Change 为 16/16 并保持 open，不提交、不归档。

### Finding correction evidence — 2026-10-27
后续只读 review 确认两项问题，均 accepted：P2 默认目录只核对首章标题，遗漏原验收脚本已有的全量独立标题断言；P3 alicesw 正式来源说明把搜索书名审计修正后的观察版本误称为源执行前固定。前节原 clean 判断保留为当时记录，但不再作为这两项问题已覆盖的证据。本次按用户授权修复并复审，没有重新采样、提交或归档。

共享断言现逐项比较全部目录标题，保留完整有序链接和连续索引检查；三源分别覆盖 563、178、92 章，po18x 仍消费全部 9 页。目录预期没有修改或从解析结果生成。在隔离副本中，原样六项目录回归通过；分别仅篡改三源第二章、末章标题时，Node 和正式 HTML 每轮均拒绝六项，共 12 项预期失败，错误信息包含各自变异标题；真实工作区源代码未变。报告为 title-baseline.json、title-second-rejected.json、title-last-rejected.json 与 title-mutation-summary.json。

alicesw 正式 observations 移除含混的 sourceExecuted=false，分别说明首次源执行前的原始页面观察、首次验收搜索断言失败后的独立 DOM 序号审计及最终书名预期修正；审计没有具体时间，明确为未知，不把 capturedAt 当作审计时间。正式 origin 仍绑定原 observations.json 摘要；补正审计/原观察/原失败的本机材料路径，并同步四个非正文场景的观察摘要和时间说明。info/chapter/search/find 的独立事实值、正文预期、响应字节和采集时间均未改动。原 observations-before-order-audit.json、acceptance-before-order-audit.json、observations.json 与 independent-search-order.json 原样保留；再次核对十条 DOM 链接连续 1..10 序号、去序号书名及原始 search=failed 记录，没有以解析结果证明修正。

新执行 pnpm test --maxWorkers=2：13 文件、227 通过、0 失败/跳过/todo；两套类型检查及 tests/sources/recorded.ts 定向 ESLint 通过。四源默认 source verify 全部 passed：三源各 6 个场景（5 recorded），fqsk 3 个场景（2 recorded），源测试通过数仍为 13/11/10/21，无跳过；17 个正式真实场景同时在 Node 和正式 HTML 默认测试中执行。隔离 pnpm build 生成 4 HTML、5 JSON 且 all.json 与单源一致，默认 dist 内容及 inode/mtime 未变。正文文件和检查实现未变，原正文严格证据结果仍适用；本轮四源默认 verify 和全量测试也重新核对正文。

修复前快照及报告位于 /var/folders/mh/vh6mkhdd3t3b_j9nzfbhrc300000gn/T/qysg-fixture-correction-P08CT3。范围核对为 259 个基线文件中仅 9 个授权文件变化，其余 250 个不变；25 份正式响应与原材料逐项摘要一致，原失败/审计、正文预期、必要合成反例、生产实现、依赖、HEAD 和空暂存区均保持不变。前阶段报告未覆盖写。

固定范围复审以本次修复前快照为比较点，检查这 9 个文件及 Node/正式 HTML/默认 verify 的既有入口；分别追踪全部标题、顺序/数量、独立事实来源、四处摘要绑定和未知审计时间，核对本轮实际测试及变异失败。code/document 判断为 clean，没有发现遗漏或新引入的可行动问题；这是主 Agent 对本次修复的只读复审，不声明独立 worker 审查，也不推广为全项目稳定性或 App 在线/实机验收。Change 保持开放，旧 Group 仍为 6/7。

## Blockers
None
