---
kind: refactor
summary: 建立纯源定义、调用级请求与错误上下文、App 兼容适配，以 fqsk 和正式 HTML 验证内部模型及原生边界；真实动态样本和 App 实机验收保留在 Group。
---

# Change: source-devloop/runtime-core

后续统一操作、三源迁移和取消/回放能力已由 [operation-replay](operation-replay.md) 实施；本文保留本 Change 选定候选的历史契约与证据，不将旧兼容入口作为当前接口。

目录迁移说明：本文原路径与验收记录属于迁移前候选；当前 core/app/source 布局与测试路径见 [source-layout](source-layout.md) 及 [CONTEXT](../../../CONTEXT.md)。迁移后的组合验证由 source-layout 记录，本 Change 的历史证据与复审结论保留。

## Proposal
建立源内部接口与 App 协议之间的明确边界，以 fqsk 为代表源贯通真实 HTML 入口。站点返回内部对象并描述请求流程，公共运行时拥有请求规范化、结果检查和错误上下文，App 适配层唯一负责全局注册、序列化和兼容兜底。参见 [Group Brief](00-brief.md) 与 [当前设计](../../specs/design.md)。

这是一项架构成果，不先另建旧结构修补阶段。作用范围为 utils/define.ts、utils/bridge.ts、utils/helpers.ts、必要编码工具、types、fqsk、运行时装配相关构建入口与测试；实现可按职责新增少量内部模块，目录名称不是验收目标。其他三源在迁移期保留受控兼容入口，由 operation-replay 迁移，不维护永久双套 API。

缺陷证据：上一轮同 HEAD 下模拟 503 时四源 info 返回空书名对象、content 返回空字符串；fetchPage 未检查 null/状态。实际桥接探针还观察到 https2 的 Origin 为 null、Referer 为 null/，小写 referer 与默认 Referer 并存。原实现的基本 HTML 入口可运行，不把全部全局注册称为已坏。

不包括新 App 错误协议、全量桥接补齐、媒体能力、Devframe 或发布 SDK 包。本 Change 的内部运行时与 App 适配边界已实施并通过本地必要检查；Group 的真实样本与 App 验收仍独立保留。

## Spec
### MODIFIED
- Requirement: 源定义在 Node 导入时不访问 window 或原生边界；内部 search/info/chapter/find 返回类型化模型，content 返回内容。App 出口仍返回原规则要求的字符串，不直接泄露内部对象或错误对象。
- Requirement: 必需数据缺失、null/异常响应和原生拒绝成为内部失败，保留源、操作、请求关联及根因；正常无搜索结果是合法空数组。页面特征由源负责。App 对已有入口沿用其现有 catch 兜底并报告诊断，不新增未经验证的原生失败协议，不声称 App UI 因此能区分所有错误。
- Requirement: 原生 handler 名称、参数次序和序列化不变；逻辑请求头大小写不敏感，显式值优先，Content-Type 与原生参数一致；不自动生成 null/null/ 这样的伪来源。特殊协议 URL 不改写成猜测的普通协议，无法可靠计算来源时不合成该默认头。原生网络语义不在此宣称已验证。
- Requirement: 实际 App 安装路径先建立服务与可调用函数，再按既有平台约定通知就绪；支持平台已就绪和事件延迟两种情况，避免重复通知，保留默认和自定义 gethelp。
- Requirement: 类型、可注册函数与能力声明有可检查的一致性；新旧源定义在 TypeScript 中互斥，对象展开或直接传给安装器也不能混合两套函数。保留 search 的 env、chapter 的 bookurl、content 的 bookurl/index 等明确上下文，允许旧源忽略未使用参数，不把未知 env 列成封闭枚举。
- Requirement: 正式 HTML 测试使用独立临时输出，继续调用同一构建入口，不能清空或改写默认 dist。默认构建的完整性和事务保护仍归 artifact-integrity。

### Acceptance
#### Scenario: 代表源入口与合成动态正文契约
- GIVEN fqsk 已有搜索/详情/目录样本，以及明确标记为合成的两次请求正文场景；请求和正文预期独立给定，不从被测解析器推导。
- WHEN 导入纯源定义，并通过正式构建 HTML 的 window 入口运行这些操作。
- THEN 导入无原生副作用，结果保持源 ID、关键数据、原生传参及字符串格式；合成场景验证请求顺序、解析和序列化，不证明真实动态响应格式。真实后续响应验收归 Group Brief 的 fqsk Integration 条件，本 Change 不等待在线补采才完成这项合成契约验证。

#### Scenario: 失败与正常空结果
- GIVEN 原生拒绝、null、503、验证页面、缺必需字段以及独立的正常空搜索页；正文另有静态/动态的已知加载、验证/受限提示与包含这些词句的正常叙述。
- WHEN 同一源操作分别经过内部执行入口和 App 适配出口。
- THEN 内部结果区分成功空值与失败，错误原因不会变成无上下文的 res.data 异常；App 出口按既有兼容约定返回并记录诊断，不输出空字段书籍作为成功模型，也不将已知失败提示作为正文；正常叙述仍可阅读。

#### Scenario: 头与初始化
- GIVEN 小写显式头、特殊协议 URL、即时/延迟就绪和 gethelp 覆盖。
- WHEN 通过真实桥接封装与装配执行。
- THEN 不产生逻辑重名头或伪来源，特殊 URL 原样到原生；注册/通知次序可观察，帮助选择正确，Node 开发对象未进入 App bundle。

## Design
最小调用链为 App 全局函数 → 兼容适配 → 源操作 → 请求服务 → 原生 transport。DOM/URL/编码继续作为可复用工具，不给每个函数新增一层无策略包装。源通过轻量上下文获取 http、缓存等实际使用的服务，简单源仍可单文件。

定义函数保持纯净，单一浏览器入口显式安装 window 函数；保留 IIFE/模块封装，不再靠剥掉外壳暴露内部变量。本 Change 仅更新完成装配必需的 build 接线，JSON 和输出切换策略归 artifact-integrity。迁移期只保留一种有明示删除条件的旧源兼容接线。

实际归属：define.ts 的 SourceDefinition.operations 描述类型化操作；runtime.ts 的 createRuntime.execute 为每次调用建立上下文，经真实 Http.request 检查响应并保留 SourceError；app.ts 安装字符串出口和诊断兜底，再初始化桥接。fqsk 只消费实际需要的 HTTP/页面服务，不引入通用插件或服务容器。其他三源的旧全局服务仅在 app.ts 的兼容分支安装；operation-replay 迁完三源后移除该分支及旧类型，authoring-cli 再更新生成器，不扩展旧接口。现有 fqsk 的 testSeeds.find 保留，录制器仍只录页面，不把它称为完整操作链工具。

核心内部接口增加严格类型检查，特别是可空响应和返回模型。先复用已有工具；若缺可执行编译器，在实施授权范围内只增加必要 TypeScript 开发依赖。Valibot 不是前置条件，出现足够的真实校验消费者后才权衡；不把类型检查等同运行时验证。

内部错误先具备可稳定识别的类别和上下文，再由 App 适配映射已有兜底。操作级报告由后续 runner 输出，核心不直接写 stdout、不调用 process.exit，也不依赖 CLI 或未来 Devframe。回退单位为代表源、源契约及其 App 接线，不只回退一半导致对象直接传给 App。

## Tasks
- [x] 保留原 fqsk 样本；以独立关键字段验收成功行为及 App 出口，新增明确标记的合成两请求契约，真实样本缺口归 Group 验收。
- [x] 建立纯源定义、内部模型、调用级上下文与错误分类，HTTP 检查保留源、操作、请求关联及原生拒绝根因。
- [x] 统一大小写不敏感的头处理和 Content-Type 传参；特殊协议原样透传，不合成 null 来源。
- [x] 显式安装 App 服务、函数与帮助后通知就绪，透传附加上下文并保持字符串与旧兜底。
- [x] fqsk 已迁入内部模型并通过正式 HTML；另三源只保留一种兼容接线，移除条件见 Design。
- [x] 增加核心 strict 检查、真实桥接和产物行为检查；已写回 design.md 与 CONTEXT.md。兼容出口与迁移取舍在现有设计中可读，无需另建重复 Decision Record。
- [x] 修复 review 的动态正文漏检：与静态分支共用已知提示校验，补内部失败、正式 HTML 兜底/诊断及正常叙述回归。
- [x] 修复 review 的测试输出副作用：正式构建可指定临时输出，测试核对默认 dist 内容及修改状态未变，结束后清理临时产物。
- [x] 修复 review 的混合定义：新旧类型互斥，补对象展开和直接安装的编译负例，保留两种合法帮助及旧配置可空判别。

## Verify
### Prior evidence
同一会话前序审查在此 HEAD 下运行 pnpm test：4 文件、20 通过、0 跳过。另按当时打包参数和模板在内存中执行四源，只替换 callHandler，观察了 503、关键词及头反例。探针曾有语法错误，修正后才取得结果；无持久化探针脚本。上述历史结果不是新核心通过证据；需要实施时重建关键回归。

本次 review 已核实 fqsk 的 content.html 含动态请求与加载占位，目录中没有实际后续正文响应，旧测试以合成文本替代。不能把该历史测试记为真实正文验收；本次修订不采样、不补造响应。

### Required
- [x] 代表源/核心定向测试及 pnpm test；覆盖独立关键字段、成功空结果、失败和合成两请求契约，报告真实/合成范围及通过/跳过数量，不伪称真实正文链已验证。
- [x] 核心严格类型检查、变更 TS/JS 定向 eslint；不将 esbuild 成功称为类型检查。
- [x] pnpm build 并核对原四源及 JSON；从真实 HTML 到实际桥接，仅替换 callHandler 检查参数、序列化、默认帮助和初始化。
- [x] 记录运行时 bundle 的体积及加载对照，不加入 Node/happy-dom/CLI 依赖；真实 App 平台验收归 Group，不能用本地模拟结果替代。

### Implementation evidence — 2026-10-25（review 修复前候选）
候选为上述 HEAD 上的本次未提交工作区；Node 24.22.0、pnpm 11.4.0、TypeScript 5.9.3。本轮修改前实际运行 pnpm test：4 文件、20 通过、0 跳过。新增正式 HTML 回归先在旧实现运行：12 项中 11 失败、1 通过，复现浏览器定义注册副作用、四源通知先于函数可用、重复就绪、小写头冲突、特殊协议伪来源及 503 假成功；缺失诊断的一项最初表现为测试读取 undefined，后补显式存在断言。合成动态正文原本即通过，不列为新修复。

- 定向命令 pnpm exec vitest run tests/fqsk.test.ts tests/app-runtime.test.ts 在迁移中为 24/24 通过；最终 pnpm test 为 6 文件、51 通过、0 跳过。fqsk 的搜索、详情、目录、发现关键字段由原样本独立确认；同样本也经过正式 HTML 的 window 入口。正文分别验证真实入口加合成后续响应，以及完全合成的两请求契约，均不冒充真实后续响应。
- 核心错误检查包含拒绝/root cause、null、无效响应字段、503、验证页、缺必需字段、正常空搜索、加载占位及并发反序完成的操作/请求关联。App 检查使用真桥接，仅替换 callHandler；覆盖旧兜底与安全诊断、原生 HTTP 参数顺序、大小写头、显式 Content-Type 选项和空值、特殊协议、即时/延迟就绪、默认/自定义帮助与 CookieJar 配置。附加 env/bookurl/index 通过实际安装器和执行器传到源方法。
- pnpm typecheck:runtime 通过，strict 范围为 utils、fqsk、types 及其导入，不宣称全仓类型检查。pnpm exec eslint utils/define.ts utils/bridge.ts utils/runtime.ts utils/app.ts utils/helpers.ts sources/fqsk.ts scripts/build.ts tests/fqsk.test.ts tests/app-runtime.test.ts tests/runtime.test.ts 通过，0 错误/警告。
- pnpm build 实际完成四源；额外解析核对 4 HTML、4 单源 JSON、all.json 的数量、对应 URL 和条目内容一致。按正式入口和同参数在内存重打包，逐源与 HTML 内联 JS 文本一致；esbuild metafile 无 node_modules、tests、scripts 或 Node 模块输入，无 bundle 外部 import。只有源、内部 utils、qysg.config.ts、被裁剪的 package.json 元数据和生成入口。
- Node 无 DOM 的独立进程可导入四源与 bridge，全局属性保持不变。该测试初次错误地假设 node -e 中 http 名称不存在（Node 实际自带懒加载绑定）；修为导入前后属性比较后通过，不把该误判列为产品缺陷。
- pnpm add 的离线解析曾因缺少既有 @types/jquery 元数据失败；只在 package.json 和锁文件 importer 显式引用已锁定的 TypeScript 5.9.3，pnpm install --offline --frozen-lockfile --ignore-scripts 随后通过，未升级其他解析条目。首次定向 lint 发现格式问题，修正后最终检查通过。
- README、docs、原 fixtures、另三源、new.ts、record.ts、json.ejs 共 32 个受保护文件的路径和内容摘要与实施前一致（SHA-256 f7716487e4074451746582e601b8084c601db1dbb65f1cd3d659f7ea0f2a2641）。
- 固定版本 RSP check --focused --json 通过，0 错误、0 警告；只保留 MODIFIED 提示。Git diff --check 通过；Change 与 Focus 保持开放，不执行暂存、提交或归档。

### Bundle / load comparison（review 修复前候选）
基线为生产修改前以 pnpm build 同一脚本生成的旧四源 HTML；候选为最终 build。字节为 UTF-8，JS 合并旧两段内联脚本与新单段脚本计算，HTML 含构建时间，不能仅由 HTML 差值推算 JS。

| 源 | HTML 旧→新 bytes | JS 旧→新 bytes | Node 加载 median 旧→新 ms | p95 旧→新 ms |
| --- | --- | --- | --- | --- |
| 69xku | 15298→15508 | 15013→15241 | 0.213→0.194 | 0.383→0.293 |
| alicesw | 17631→17655 | 17336→17378 | 0.200→0.188 | 0.299→0.306 |
| fqsk | 17866→17332 | 17574→17058 | 0.209→0.192 | 0.767→1.719 |
| po18x | 18092→17996 | 17796→17718 | 6.959→7.275 | 20.010→22.378 |

加载对照在同一 Node 进程交替执行旧/新脚本，各预热 10 次、记录 100 次；计时包含创建 vm context、编译和执行脚本，原生 callHandler 仅返回 null，提供 URL、TextDecoder/TextEncoder，不执行网络和 DOM 解析。首次探针未提供 TextDecoder，po18x 装载失败；补齐同一宿主条件后对四源整体重测，以上为修正后的结果。PO18 的导入会构造既有 GBK 编码表；其源与编码实现未调整。本次数字含调度/GC 噪声，fqsk p95、PO18 median/p95 均有上升，不据此宣称性能全面改善或无回归，更不替代真实 WebView 测量。

### Review corrections — 2026-10-25
本节是 runtime-core 独立验收候选的三项 review 修复证据；前面的 51 项测试及体积/加载数据为更早候选的历史记录。后续可靠构建组合及其复验证据见 [artifact-integrity](artifact-integrity.md)，不要把此处的历史构建行为作为当前实现事实。

- R1（P2，动态正文漏检）：accepted，已修复。fqsk 的动态和静态正文调用同一已知失败提示校验；识别加载占位、独立验证/受限提示和相应 title/h1，正文中的普通叙述仍可阅读。覆盖带加载图片的“内容读取中...请稍候”已知形式，不猜测真实后续响应格式。
- R2（P2，测试改写正式产物）：accepted，已修复。同一 build.ts 接受 `--outdir`；正式 HTML 测试使用 mkdtemp 目录并在 afterAll 清理。实际断言默认 dist 的文件内容、inode、修改时间以及目录修改状态未变，同时核对临时目录的四源 HTML、四个单源 JSON、all.json。显式输出只写入、不清空该目录；默认 pnpm build 的清理行为保持原样。
- R3（P2，混合定义静默丢函数）：accepted，已修复。SourceConfig 排除 operations，SourceDefinition 排除旧顶层 App 函数；安装器以 operations 是否为 undefined 判别。`tests/types/source-definition.ts` 纳入 strict 检查，覆盖两种合法定义以及展开混合、直接安装混合三项编译负例；运行时测试保留自定义帮助和 CookieJar，并覆盖旧配置显式 operations: undefined。

修复前，新增 fqsk 回归运行 17 项：13 通过、4 失败，直接复现动态加载占位、动态验证页、动态受限提示及静态验证页被当作正文；空动态响应已经失败，不计为新修复。新增类型负例使 strict 检查出现三处 TS2578（未使用的 @ts-expect-error），证明原类型放行了混合配置。两项失败结果保留，修复后的覆盖以最终候选为准。

- 最终 `pnpm test`：6 文件、62 通过、0 跳过（fqsk 18、正式 HTML 24、运行时契约 5、旧三源 15）；包含内部失败与实际 HTML 字符串兜底、parse 诊断及两个动态请求的覆盖。正文响应仍明确区分真实入口与合成后续响应。
- `pnpm typecheck:runtime` 通过，包含合法定义正例与三项编译负例。定向 ESLint 对 sources/fqsk.ts、utils/define.ts、utils/app.ts、scripts/build.ts、tests/fqsk.test.ts、tests/app-runtime.test.ts、tests/runtime.test.ts、tests/types/source-definition.ts 通过，0 错误/警告。定向 lint 曾报告 afterEach/afterAll 声明次序，调整后通过。
- 在全量测试结束后单独运行默认 `pnpm build`，实际完成四源；额外解析核对 4 HTML、4 单源 JSON、all.json 一致。按正式入口和相同参数在内存重打包，与磁盘内联 JS 逐一一致；metafile 无 Node、scripts、tests、node_modules 输入，也无 bundle 外部 import，类型负例和测试工具没有进入 App。
- 固定版本 RSP check --focused --json 通过，0 错误/警告，只有 MODIFIED 提示；git diff --check 通过。前述 32 个受保护文件摘要仍为 f7716487e4074451746582e601b8084c601db1dbb65f1cd3d659f7ea0f2a2641；HEAD 未变，暂存区为空，Change 与 Focus 保持开放。

当前体积及加载对照仍使用本轮生产实现前保存的原四源 HTML 基线。UTF-8 字节口径、同进程交替顺序、10 次预热、100 次记录和 vm 计时范围与上节相同；以下为本次重新执行的数据，不复用旧候选的计时。

| 源 | 当前 HTML bytes | 当前 JS bytes | 原基线→当前 Node median ms | 原基线→当前 p95 ms |
| --- | --- | --- | --- | --- |
| 69xku | 15513 | 15246 | 0.189→0.173 | 0.247→0.233 |
| alicesw | 17660 | 17383 | 0.196→0.183 | 0.261→0.244 |
| fqsk | 17546 | 17272 | 0.188→0.168 | 0.205→0.184 |
| po18x | 18001 | 17723 | 5.967→5.935 | 12.595→13.099 |

fqsk 内联 JS 比原基线少 302 bytes；PO18 p95 仍有上升，数据含调度/GC 噪声，不能宣称性能全面改善，也不能替代 WebView 验收。

### Limits
本地 DOM、模拟原生和历史 fixture 不证明站点现时可用或原生特殊协议网络行为。合成正文契约可以验收内部运行时，但 fqsk 真实后续响应缺口仍阻止对应 Group 集成项通过；两者不能合并成一个通过结论。App 中新错误 UI、新回调开关等不作为本 Change 的隐含要求。

余三源的错误吞并、编码/多页目录等迁移反例由 operation-replay 处理；异步上限、取消、回放和操作诊断尚未实施。单源失败发布部分合集、JSON 特殊字符和输出保护已在 artifact-integrity 的选定组合候选修复并复验，证据由该 Change 拥有。新源生成器及现有录制器未迁移到内部操作链，归后续已规划边界。上述后续任务与真实 App/在线验收不属于本 Change 的隐含关闭条件。

## Blockers
None
