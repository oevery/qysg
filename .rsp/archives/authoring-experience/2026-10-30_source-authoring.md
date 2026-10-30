---
kind: refactor
summary: 书源契约、公共解析与生成器编写体验收敛
---

# Change: authoring-experience/source-authoring

## Proposal
将共享纯类型、source-kit 结构、字段读取、公共解析和生成器收敛为一个书源编写成果。四源复用稳定流程，选择器、编码请求、动态正文及登录规则仍由各源负责；不建立万能解析器、规则语言或站点模板。

本记录按 2026-10-30 用户授权合并原 core-composition、source-structure、parsing-conventions 三个开放子 Change。保留实现、失败和验收边界，旧文件由本文件替代而非归档为另一次成果；平台 SDK 仍归 [bridge-sdk](2026-10-30_bridge-sdk.md)。合并阶段不包含提交、发布、联网采样或实机验收。

## Spec
### MODIFIED
- Requirement: `src/types/` 只持有共享纯契约，不依赖实现；`src/source-kit/` 不依赖 App、Node 或站点。保留唯一 `#src/*` 映射，作者入口显式导出且内部不回引；局部类型就地维护。
- Requirement: 四源保持既有请求、有效结果、错误 code/field、坏条目及空列表策略。共享流程不猜测地址基准、目录回退、作者前缀或动态正文规则；保留源定义拒绝旧顶层函数与 operations 混用的约束，不用 exact-key 额外收紧合法变量。
- Requirement: Q 遵守结构契约，统一文本、属性回退、存在性和显式基准地址读取。简单字段内联，共用节点及复杂转换、分支、校验保留具名变量；说明性注释使用中文。
- Requirement: 内部调试使用 list/info/chapter/content，仅在 App 安装边界映射为 0/1/2/3；缺省仍静默，不自动推断或新增事件，旧 bridge.text 数值入口保持兼容。
- Requirement: 生成器提供可读的组合示例、详情必填检查、目录回退确认提醒及完整发现映射；未完成解析和登录继续报告 implementation.todo，不将示例或空结果当作完成。
- Requirement: PO18 不新增 Array.at 环境要求；正文接受结构 Q 与原生 Element。爱丽丝保持批准的旧业务语义：Cookie 调用失败返回登录页，辅助缓存失败不否定已确认登录，两次写入独立按原顺序尝试；取消、预算、超时及 HTTP 失败不被降级，共享严格服务不放宽。

### Acceptance
#### Scenario: 同一书源由两端执行
- GIVEN 正式/历史 fixture、独立预期及空列表、坏条目、分页和动态正文边界。
- WHEN 经统一 runtime、Node 回放和正式构建 HTML 执行四源。
- THEN 返回结果、请求、诊断和原生协议符合既有边界；阶段性对照不得替代最初 HEAD 的兼容性审查。

#### Scenario: 编写接口与生成器
- GIVEN 作者入口、纯类型入口和八种 GET/POST/find/login 生成配置。
- WHEN 类型检查、生成并执行未完成或已补齐的示例。
- THEN 依赖方向及旧字段拒绝约束成立，正常附加字段变量仍合法；TODO 不伪装成功，补齐后保留必要字段检查，调试文本仅在 App 边界转换。

#### Scenario: 兼容与降级
- GIVEN 缺少 Array.at 的宿主、结构 Q/跨宿主 DOM、Cookie/辅助缓存拒绝与控制错误。
- WHEN 调用实际 PO18 章节和爱丽丝装配入口，以及公共正文提取。
- THEN 目录与正文正常工作，源级降级符合上述业务约定；真实 HTTP 失败和控制错误仍传播。

## Design
共享模型、源定义/操作、上下文/服务、HTTP、DOM 查询及错误码归 types；App 函数签名和名称表归 App，源定义仅保留旧字段拒绝键约束。source-kit 的定义工厂、runtime、错误、HTML、URL、编码与 books/chapters/content 按职责归位，所有生产消费者、测试、配置、有效文档及生成器同步迁移，历史证据路径不机械重写。

createBook 统一可选默认值；bookList 统一容器和条目读取，以 containerField/itemField 表达诊断，skip 不携带无用条目字段。目录提取与分页共享既有检查策略、预算、防循环、去重和连续索引。readContent 接受选择器或解码片段，特殊动态响应识别和回退仍留源。严格 Base64/UTF-8 算法归编码模块；爱丽丝目录推导只在源内复用。删除未使用的 transform 扩展，不追加框架。

四源和生成器统一 document、item/row、titleLink 与 pageNumber 等命名，简单字段直接提取，公共节点不重复查询。生成代码多行可读，保留未完成保护。调试文本契约与原生数值协议分别归 types/runtime 和 app/protocol，install 执行显式映射。

整体 review 后，PO18 用下标取最后匹配链接；正文按 raw 解包而非依赖具体类身份；爱丽丝只降级对应 cookie/cache 字段的 transport/unsupported 服务错误。平台 SDK 的严格失败机制仍由 bridge-sdk 负责。

## Tasks
- [x] 共享契约、source-kit、作者入口及所有消费者归位，保留既有类型接受范围。
- [x] 抽取模型、书单、章节、正文、发现及编码共性，保留站点差异和失败策略。
- [x] 统一字段读取、命名、内联风格、公共参数和具名调试类型。
- [x] 完善生成器、多行示例、必填检查和 TODO 保护，同步导航与稳定 Spec。
- [x] 修正整体 review 三项发现，完成生产接缝回归及新的独立只读复审。

## Verify
### Required
- [x] pnpm test、pnpm typecheck:runtime、pnpm typecheck:tools、pnpm lint。
- [x] pnpm build；核对 4 个书源 HTML、4 个单源 JSON、all.json 的 4 条一致记录及 index.html。
- [x] 类型/依赖边界、八种生成配置 strict 编译、阶段性前后对照与实际 App 调试映射检查。
- [x] 正式 HTML 缺 Array.at、结构 DOM、实际爱丽丝服务失败及控制错误回归；独立复审。
- [x] 固定 RSP 4.0.0 check、git diff --check 与合并后的引用/Focus 检查。

### Result
**最终候选与复审（2026-10-30）**
- 固定发现修正后：15 文件、255 测试通过，0 失败、0 跳过；双类型检查、全量 lint、四源构建及上述产物一致性核对通过。未修改正式 fixture、依赖、构建目标或添加 polyfill。
- 新的、未参与实施的审查者以 HEAD `a6ae660ae6dda95b160339143c4d37999949c16f` 至工作区为范围独立只读复审，未发现新的可复现阻塞问题，确认三项修复。新执行全量 255 项与差异检查通过；双类型检查、lint 和独立构建复用前次证据。具体回归位于 `tests/app/entry.test.ts`、`tests/app/sdk.test.ts`、`tests/source-kit/parsing.test.ts`，类型约束位于 `tests/types/`。

**关键失败与修复**
- 组合阶段 237 项中曾有 1 项失败：旧生成器测试期待未实现登录成功。按明确未完成契约改为断言空登录 URL、false、implementation.todo，且无登录网络/Cookie 请求；未删除场景。原四项公共组合回归已迁至 tests/source-kit/parsing.test.ts；移除无消费者 transform 后，类型、lint 与五文件 59 项检查通过。
- 整体 review 复现 PO18 缺 Array.at 时目录为空、合法结构 Q 抛 TypeError，以及严格服务使爱丽丝缓存拒绝返回 false、Cookie 拒绝返回空串。用户确认爱丽丝恢复旧降级行为；不能将第一轮严格服务变化宣称为相对 HEAD 完全等价。修复前新增接缝回归为 5 失败、67 通过，修复后定向三文件 72 项通过。
- PO18 正式 HTML 回归覆盖无下一页、多匹配以及最后链接空 href；正文覆盖真实 Q、同 raw 的绑定方法包装、原生/异宿主 Element 和空节点。爱丽丝实际装配覆盖两次缓存任一拒绝、Cookie null/空/长度 50/51/拒绝、HTTP 503，以及 cancelled/budget/timeout 不被吞掉；通用源的严格失败回归仍保留。
- 各阶段定向 lint 曾发现排序、空行和测试命名问题，均修正后通过。临时对照器曾因 macOS /tmp 与 /private/tmp 导致错误类重复身份，初次诊断对照无效；规范化 realpath 后完整重跑通过，不把工具装配失败当作产品回归。

**分阶段等价与边界证据**
- 结构迁移阶段：237 项全量及双类型检查、lint、构建通过；类型擦除后的 40 项声明/生产消费者一致，6 个纯类型与 11 个 source-kit 文件的依赖方向及内部不回引检查通过，93 个有效文档本地路径存在。旧 App 字段全部拒绝、非协议附加字段变量仍合法，未采用 exact-key。
- 字段/流程阶段：240 项全量通过；36 次正式/历史 fixture 与 64 个合成边界，共 100 次对照的结果、状态、诊断、预算、请求身份/次序和响应一致。仅合成传输的当前采集时间排除比较。覆盖四源空/缺容器/坏条目、PO18 空中间页/循环/预算/后续失败、fqsk 动态回退/失败提示、爱丽丝封面优先级/目录回退及 69 空值/非法编码/原始封面地址。
- 简单内联阶段：六文件 75 项定向、240 项全量、双类型检查、lint 和构建通过；另一组 100 次对照保持 JSON、诊断、请求、Q 调用计数及校验序列。八种生成配置仅 mapper 变化，同一 titleLink 查询明确由两次减为一次、输出一致；其余源码不变。
- 参数与调试阶段：242 项全量、双类型检查、lint、构建及八种生成配置 strict 编译通过。100 次 Node 与 100 次实际 install/bridge 配合原生替身的对照保持数据、JSON、诊断、请求、查询计数、校验序列及所有 handler 参数/内容/顺序。91 次 text 事件中 0/1/2/3 分别 28/19/21/23 次，9 次 fqsk/PO18 发现保持静默。类型回归拒绝数字调试类别和 error 分支缺失 itemField。
- 以上对照分别相对于各阶段开始副本，临时对照器不入库；它们不是整个改造相对 HEAD 的穷举证明。最终兼容性结论结合三项修复与独立 review，不以旧阶段结果覆盖新行为决策。

### Limits
四合二阶段仅修改工作记录与 Focus，复用未变实现的验证，不重新宣称运行全量测试。后续经用户明确授权归档并本地提交，交付核对仍复用未变实现的验证。离线与原生替身不证明站点当前可用、全部 HTML 变体或真实 App/WebView 验收；不推送、发布或刷新 fixture。

## Blockers
None
