---
kind: group
---

# Change Group: source-devloop

## Goal
让维护者和能执行本地命令的 AI 使用同一份书源实现完成“取得/导入初始样本 → 生成 → 执行 → 根据证据修正 → 回放回归 → 检查 App 产物”，减少手工拼接请求、mock 和判断结果的步骤。以实际操作可复现、诊断可定位和 App 契约可验证衡量收益，不以引入框架或新增界面衡量完成度。

## Scope
- 基线为 2026-10-25 的 HEAD `71077dd3e36622852cacad6583893bb1177f5506`，现有源为 alicesw、69xku、po18x、fqsk；README 与 docs 的既有改动保留。当前架构见 [design](../../specs/design.md)，本 Group 采用的 App 参考为 2.2.1023/build 258，不推断是最新规范；该版原始资料现位于[固定参考入口](../../../docs/reference/app/书源规则说明.md)，来源与摘要见同目录提取记录。
- 本 Group 替代 source-hardening 的未实施规划：先修旧结构再整体迁移容易重复工作，且把调试台和 App 能力补齐提前当作目标。旧 Group 未提交、未实施、没有完成任务，按用户本次授权删除；不归档成已完成工作。原缺陷与证据分别保留在本 Group 的相关子 Change。
- 架构成果：纯源定义和内部模型、App 适配出口、显式运行时安装、统一执行器、可替换的请求与 DOM 环境。保持单仓库和少量内部模块，不先拆发布包。
- 开发体验成果：首次建源沿用外部浏览器/已有工具采样，再导入已保存页面；导入不要求源或解析器已实现。样本导入、候选响应和操作回放归 operation-replay，命令与操作说明归 authoring-cli，不建设抓取平台。后续同一操作支持请求匹配、录制、离线回放和结构化诊断。
- 可靠交付成果：四源独立 HTML、可准确往返的 JSON、失败不破坏旧产物、真实公开入口验收。

## Shared Constraints
- 当前用户已授权 runtime-core、artifact-integrity、source-layout、operation-replay 及 authoring-cli 的实施、必要验证与缺口记录，明确不提交、不归档。除下一条单章授权外，联网录制、推送、发布、部署或系统配置不在本次范围，不把 status 的 ready 当作额外实施授权。
- 2026-10-26 后续授权：对 fqsk 一个公开章节定向联网采样并完成本地验收，保留失败记录和剩余缺口，不提交、不归档。本次由 operation-replay 执行样本/回归工作，Group 核对真实动态样本条件；不扩展到其他源、整本采集或 App 实机验收。
- 2026-10-26 用户授权将已满足的技术前置移到各 Change 的 Design，保留完成项开放；归档不再作为继续实施的前置。尚未满足的技术依赖继续留在 Blockers，不绕过验收。
- 保留源 ID、App 全局函数名、handler 名称/参数次序、JSON 字符串和正文字符串契约。内部模型可以调整；App 失败出口先兼容现有入口的兜底方式，内部运行结果和 CLI 必须区分失败与正常无结果。新 App 错误协议及 UI 表现变更留待单独核实。
- 不先在旧源重复修复再迁移。已确认缺陷分配给实际拥有该规则的边界，在源迁移时通过反例修正；构建完整性可独立处理。
- 复用现有 Node.js 24、pnpm 11.4.0、esbuild、Vitest、happy-dom、ESLint。核心需要显式类型检查，不能以打包代替。除必要类型检查工具外，新依赖必须有具体消费者和被替代的维护成本，不预设新增库清单。
- 首期不引入 Devframe、Web UI、MCP、常驻调试服务器、自动调用模型服务、通用爬虫 DSL、插件系统或多个 npm 包；不为未来扩展搭框架。citty/consola、Valibot 等仅在实施发现实际重复职责时选用，c12/ufo/tsdown 没有既定接入任务。
- 原生环境使用真实 WebView DOM；本地环境复用已有 happy-dom 等受控 DOM 支持。只换 HTTP 不足以运行现有源。Node 不具备的 WebView 登录、过盾、特殊协议能力必须明确报不支持，禁止静默用普通 fetch 假装等价。
- 测试只替换必要外部边界；预期来自独立确认的样本/协议，不能把解析器输出或 AI 自己生成的答案当作 oracle。原样本不覆盖、不虚构采集信息；失败和缺口保留。
- TS/JS 修改定向 eslint；源修改定向 vitest，公共跨源修改 pnpm test；桥接/注册/构建变化运行 pnpm build 并核对四个 HTML、四个单源 JSON 和 all.json。故障构建及生成实验使用隔离目录。
- 在线站点、外部采样、录制、App 验收和模型对比实验各有范围；导入已有文件默认不联网，不伪造未知的请求或采集信息。离线回放、类型检查和构建不证明外部行为。
- 本地异步执行有可配置的请求等待上限、操作截止时间及取消路径；仅约束异步 I/O，不扩展为任意代码沙箱，不将停止等待原生回调称为原生请求已取消。

## Slices
- `source-devloop/source-layout`: 源码与模板按职责归位、统一内部导入并验证四条工具链；独立于在线采样和回放能力实施。
- `source-devloop/runtime-core`: 内部源契约与 App 运行时边界；以 fqsk 代表源贯通内部模型、请求、错误及真实 HTML 入口，原生适配可独立验收。
- `source-devloop/operation-replay`: 四源共享的本地执行、录制/回放和请求诊断；迁移其余源，把搜索编码、分页与失败反例纳入真实操作链。
- `source-devloop/artifact-integrity`: 独立保障完整构建、JSON 正确性及旧产物保护，兼容迁移中的源身份读取，不拥有源业务逻辑。
- `source-devloop/authoring-cli`: 基于既有执行与构建服务提供非交互生成、运行、检查入口及简洁 AI 使用说明，验收新增和修复任务的实际工作步骤。

声明顺序表达阅读主线；确切依赖只在子 Change 的 Blockers 中维护，由 RSP status 推导，不复制实时状态。

## Completion Conditions
- [x] 全部子 Change 的适用验收有实际结果，已确认缺陷均有修复证据或明确的剩余范围，不把候选能力称为已支持。
- [x] Integration: 最终组合版本中，同一源操作由 CLI/测试调用相同执行器，在回放和 App 适配入口得到语义一致的成功结果及可追踪错误；不能保留另一份请求或解析实现仅供测试。
- [x] Integration: 最终 runtime 与可靠构建组合后，复验四源真实 HTML 入口及 JSON 对应关系、初始化、帮助、返回序列化和原生传参；Node 开发工具及调试依赖未进入 App bundle，体积与加载变化报告实际数据。该组合复验由本 Group 拥有，不作为 artifact-integrity 等待另一 Change 的隐含完成条件；子 Change 只验收其选定候选版本。
- [x] Integration: 冻结样本下的特殊关键词、503/null、动态正文合成契约、循环/多页目录、请求不匹配、异步超时/取消、生成器分支及构建失败反例均在最终版本通过；必要用例不允许静默跳过。合成契约通过不能替代下一项真实样本验收。
- [x] Integration: fqsk 真实动态正文样本验收具备可关联同一章节的入口页、实际后续响应、必要请求信息及独立确认的正文预期，并在最终 HTML 和回放入口验证。来源、真实/合成及未知信息明确标记；缺少后续真实响应时此项保持未完成，Group 不得据合成数据关闭。
- [x] Integration: 一项隔离新源任务从仅有网址或外部保存页面开始，走外部采样/导入 → 生成 → 执行 → 检查，不预先假定已有完整场景；另用相同冻结输入完成缺陷修复对照。记录手工步骤、失败定位及额外代码，外部采样按任务授权执行。没有 AI 实测时不得声称轮次或耗时已经降低。
- [ ] App 平台初始化及四源基础阅读行为完成独立验收；未能执行的设备/在线范围明确保留，不能据离线通过宣布整体可用。

五个子 Change 均已完成适用的本地实施与检查，全部保持开放，Group 当前为 6/7。本 Group 的单章采样验收候选为 operation-replay 记录所列 76 文件，SHA-256 为 c73e23196fc526253be5886a4eaa6e41c92a956c5f638df4ccf2116ad865a3bb，当时全量 175 项且无失败、跳过或 todo；四源既有 CLI/产物验证及该次 fqsk 真实正文的回放、源测试、正式 HTML 与 verify 共同支持已勾选项。后续 Node 工具增强及其验证见独立 Change [source-fixture-evidence](../source-fixture-evidence.md)，此处摘要不代表后续工作区。fqsk 一个公开章节已取得真实入口和后续响应，独立浏览器摘要暴露并验证修复了 67 个隐藏干扰字符；具体失败、预期来源与边界见 [采样证据](operation-replay.md#fqsk-live-sample-evidence--2026-10-26)。五份 JSON 与采样前解析值相同，另三源内联 JS 逐字节不变，fqsk 为 18104→18189 bytes（+85）；该次未测 WebView 加载时延。隔离新源/排行反例仍为显式合成样本，步骤对照不等于真实 AI 收益。App 实机项保持未完成，Group 不关闭；其他章节、长期在线状态与 po18x 整本真实分页链也未验收。

## Durable Outcomes
- Current facts: 已实施边界写回 `.rsp/specs/design.md`；源接口/环境导航归 `CONTEXT.md`，命令、完整 authoring 编排和样本流程归 `guide.md`。fqsk 单个公开章节已完成真实采样与本地验收；隔离任务步骤已有对照，其他在线范围、App 实机和 AI 轮次/耗时收益仍未验收。
- Lasting rationale: 仅对真实形成的 App 兼容出口、执行环境和证据取舍在 `.rsp/specs/decisions/` 留必要说明；诊断结果和样本跟随其源/测试，不新增独立证据账本。
- Deferred: filter/findfilter/callbackjs、新 Find/Login/Book 模型、额外原生桥接、媒体/段评和全编码覆盖保留为已知能力缺口，现行范围见 [App 能力边界](../../specs/design.md#app-能力边界)与编码契约。http2/https2 的默认来源头语义仍需原生依据，本 Group 不宣称原生网络验证。
- Deferred: Devframe 仅在实际反复需要 DOM 可视化、长请求链交互或多客户端共享状态时重新评估；优先证明 CLI 无法充分解决的任务及可减少的自研代码。MCP 同样以具体调用需求为前提，不因 AI 使用 CLI 就成为必需。

## Blockers
None
