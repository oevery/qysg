# Project Design: qysg

## Purpose
为轻悦时光 App 工程化维护书源：使用 TypeScript 定义站点元数据和解析函数，生成独立 HTML 及 JSON 导入索引。消费者是维护书源的开发者和加载产物的 App WebView。

## Boundaries
- 仓库负责书源解析、共享 DOM/编码工具、JS 到原生桥接封装、静态产物构建和离线测试。
- App 负责原生 handler、网络执行、WebView、登录交互及阅读界面；站点负责在线内容与页面结构。仓库的 mock 或 fixture 不证明这些外部系统当前可用。
- 构建结果位于 `dist/`；托管发布是独立操作，不由构建成功自动触发。
- App 新增能力、筛选和事件等兼容性缺口以[既有审查](../../docs/reviews/qysg-2.2.1023.md)为背景，尚未实现的建议不属于当前支持承诺。

## Contracts
- 每个 `src/sources/*.ts` 默认导出 `defineSource()` 返回的配置，元数据 `id` 用于 HTML 和 JSON 文件名，只含字母和数字，与源文件名严格一致，大小写不敏感判重，保留名 `all` 不可用。构建在写入候选前校验身份及发布元数据的必需字符串、可选字段类型。
- `defineSource()` 在 Node 和浏览器均仅返回定义，无全局注册或原生调用；全局函数由 `src/app/install.ts` 显式安装。修改可调用能力时同步检查类型与注册列表。
- 四源的 operations 通过调用级上下文使用 HTTP 和页面工具，搜索、详情、目录、发现返回类型化模型，正文返回字符串。App 适配层拥有 JSON 序列化和兼容兜底；App 消费格式不变。search 的 env、chapter 的 bookurl、content 的 bookurl/index 原样透传，未知 env 仍可使用。alicesw 登录通过上下文访问 App Cookie/缓存，布尔返回保持原语义。
- 旧式顶层函数配置、全局服务、app/legacy 与兼容安装分支已经移除，TypeScript 对展开混合和直接混合安装均拒绝。生成器同步输出内部契约，未完成解析明确报 implementation.todo，不以默认空结果冒充完成。
- 内部执行区分原生拒绝、无效响应、非 2xx HTTP、解析/编码失败、分页/预算、不匹配、超时、取消、不支持能力及文件错误；错误携带源、操作、请求关联及可用根因。源拥有页面特征和必需字段检查，正常空搜索返回数组。App 入口沿用空数组 JSON、空对象 JSON、空正文或登录 false 等兜底，通过 log 报告安全诊断；诊断不复制 URL、请求头、正文或异常消息，不能据此声称 App UI 已区分错误。
- fqsk 的动态和静态正文共用已知失败提示校验：拒绝加载占位、验证/受限提示或对应标题页面，正文中普通叙述的提示词不作为失败依据。动态响应在提取正文前移除 aria-hidden="true" 子树，避免已确认的透明零尺寸节点污染正文；不实现通用 CSS 可见性判定，也不承诺识别所有未知验证页。
- 69xku 保留静态正文解析；空 rtext 容器遇到已确认的 encoded/decodeBase64Utf8 脚本格式时，只提取 Base64 数据并严格 UTF-8 解码，不执行站点脚本，不依赖 Node、atob 或新增原生 handler。未知格式和无效编码不作为成功正文；当前 POST 搜索参数与实际表单保持一致。
- 原生 handler 名称、参数次序及序列化由 `src/app/bridge.ts` 承担。项目公开方法名与 App 参考 JS 可以不同，调用原生边界时仍须遵守对应契约。
- HTTP 头以大小写不敏感方式合并，显式头优先于默认值；POST 的显式 contentType 选项优先于头并同步到原生参数。仅普通 HTTP(S) URL 合成默认 Origin/Referer；http2/https2 原样传原生，不合成伪 null 来源。原生网络行为另行验收。
- App 安装器先建立服务、默认或源级帮助及已实现函数，再执行平台就绪通知；已就绪时立即通知，延迟平台事件只通知一次。
- Node 的 runSource 与 App 均调用 createRuntime，源不另写本地请求算法。每次本地运行拥有独立 DOM，通过上下文注入 Document，不安装共享全局 HTTP/DOM。Node 默认离线，WebView 登录、过盾和特殊协议不以普通 fetch 模拟。
- 本地单请求等待、整个操作截止和目录页数预算默认为 10000ms、30000ms、100，调用者可显式调整，报告包含生效值。取消/超时后停止后续请求和成功提交，忽略迟到结果，清理本地计时器、监听与 DOM；不能据此声称原生或不合作传输已经中止。同步死循环不在抢占保证内。
- 回放按源/操作输入、方法、已编码 URL/body、规范化请求头和次序严格匹配；意外请求、缺响应、未消费响应均失败，不回退到网络。报告默认只含摘要和安全诊断，CLI 的 details 开关才返回解析数据，完整响应按本地文件读取。
- 录制从 testSeeds 的操作输入调用实际源逻辑，不再消费 URL/body 请求模板。有效操作的新记录与失败响应候选使用独立目录，文件先在临时目录写完后切换，不覆盖历史 HTML。候选没有独立预期，不自动成为正确答案。凭据响应头不持久化，原始响应仅在本地样本目录按需保存。
- 初始文件导入不要求源存在或解析成功，默认不联网，未知源/请求/状态/字符集/采集时间保留未知。只有 HTML 的候选不能当作完整回放；旧样本适配场景明确标记合成请求/200 与历史 HTML，不冒充原始网络采集。
- Agent 可将任意适用工具取得的材料整理成 sample.json 的 evidence v1 清单，离线导入验证相对文件、真实路径和 SHA-256，不读取浏览器会话或解析任意 HAR/Trace。材料保留原始响应/DOM/转换/未知类型、逐项来源、已知元数据和认证交接；已有场景但缺部分响应时仍保留 candidate，并只对已取得材料核对摘要，冻结前须补齐。已列材料丢失、路径或摘要错误仍失败。来源是采集者声明，文件摘要只证明关联和完整性；已有场景逐响应摘要/来源与外层清单冲突时明确拒绝，不静默升级。
- 显式 fixture 预览/冻结不要求源实现存在；资料就绪后独占创建平面响应、预期和场景文件，响应字节保持不变，scenario 最后可见，拒绝覆盖和大小写冲突。冻结记录逐响应来源、原材料摘要及转换/认证前提，排除已知凭据响应头；不会自动识别任意正文中的秘密，Agent 应先整理脱敏输入。
- 场景 response.fileEncoding 指定响应文件的实际文本编码，缺省为旧 UTF-8 快照；原始 GBK 文件显式标为 gbk，加载严格解码，冻结保留原字节和编码。HTTP charset 与文件编码分开，不能据前者重解释旧 UTF-8 文件。重新录制保存解码后的 UTF-8 文本，写入 fileEncoding=utf-8；回放和正式 HTML 检查仍复用同一加载结果。
- 开发 CLI 的帮助、非交互生成/预览、导入、运行/回放、录制和验证均复用 Node 服务。生成候选由同一纯函数返回；预览不写盘，写入校验身份、必需元数据、GET/POST 和能力开关，拒绝保留 ID、已有文件及大小写冲突，独占创建文件。未完成解析仍明确报告 implementation.todo。
- verify 调用现有两套类型检查、目标源 Vitest、显式或默认的顶层场景、完整隔离构建和实际 HTML 的 App 出口对照。源测试负责独立语义预期，App 对照负责所选场景的装配/请求/序列化；缺测试、缺场景、空测试或跳过必要检查均非通过。默认 dist 和历史 fixture 不变，临时构建清理；外部检查工具各限 30 秒，App 异步检查复用运行器的预算/取消。不承诺抢占完整构建或同步代码，源与测试仍须遵守离线约定。
- verify 另读取场景旁同名 .expected.json，在 Node 和正式 HTML 出口实际核对正文摘要、长度、段落及输入摘要；支持 browser-accessibility-tree、fqsk 既有规范化，以及保留词间空格和协议同名文本的 trim-lines-preserve-whitespace。后者统一换行并 trim 每行及整体首尾，不删除行内空格。其他操作的独立事实由源测试或冻结材料的字段/链接断言保障，正式 HTML 对照核对装配。默认旧场景缺预期不改变本地状态，逐场景证据如实显示 missing/unsupported；--require-evidence 要求全部选中场景有完整 recorded 交换和独立核对，缺项 incomplete，资料或实际核对错误 failed。live/device 的 not-run 不由采集时间、来源声明或本地 passed 推断升级。
- CLI 默认输出版本化 JSON 摘要，非通过非零退出，SIGINT 为 130。details 才包含解析数据和 requests[].match 的脱敏地址/匹配指纹，不打印原始请求头或 body。验证列明实际回放范围与限制，不将离线契约、构建或命令可用当作设备/站点验收或 AI 效率提升的证据。
- UTF-8/GBK 编码拒绝不可表示字符和非法代理字符，不静默删除；旧编码标签签名保留，其他目标或非 UTF-8 源参数明确拒绝，不承诺全编码支持。网络响应按声明字符集严格解码，已知字符集和原始字节可随响应记录。
- po18x 目录检查已访问 URL、页数预算与后续页失败，章节按地址去重并保持连续索引；循环或未完成目录不能作为部分成功返回。
- 构建通过 `defu` 合并源元数据与默认值，以 esbuild 打包显式 App 入口，保留完整 IIFE 的 ES2017 JS，再用 EJS 生成 HTML。JSON 引用 `BASE_URL` 下对应 HTML；测试种子不属于发布元数据。
- 输出包括全部已发现源的 `dist/html/<id>.html`、`dist/json/<id>.json` 以及 `dist/json/all.json`；空源集、任一源失败或候选校验失败均非零退出，不发布部分合集。JSON 显式映射发布字段并使用 `JSON.stringify`，特殊字符逐字往返，不发布 testSeeds，不再使用 JSON EJS 模板。
- `src/node/build.ts` 的 `buildSources()` 每次调用使用独立的 tsx 加载作用域读取配置、源及其依赖，读取结束后注销加载器，避免同进程重建复用旧元数据。在输出同一父目录生成候选，落盘后检查完整文件集合、JSON 内容，并核对当前模板的无属性内联入口完整包含本次编译 bundle，注释中的脚本不算入口，再整体替换输出。除前置目录保护外，切换前还按 esbuild 编译图保护实际输入文件的真实路径，避免嵌套链接或外部依赖被输出替换。切换失败先恢复旧目录；若恢复本身也失败，保留旧目录备份并报告恢复位置。服务不退出进程，命令入口负责退出码；成功后的临时清理失败仅报告警告。

## Structure
- `src/sources/` 拥有四源站点解析规则，公共模型与唯一内部定义由 `src/core/source.ts` 维护。
- `src/core/runtime.ts` 拥有调用级 HTTP 检查、错误上下文和页面服务，依赖 `src/core/http.ts` 的传输契约，不依赖 App 实现。`html.ts`、`parsing.ts`、`encoding.ts` 拥有 DOM、纯解析和编码工具；DOM 工具在执行时使用宿主 DOM，不在导入时创建 DOM。
- `src/app/install.ts` 拥有浏览器装配、序列化与兼容出口；`src/app/bridge.ts` 保留原生封装，普通请求头策略由 core/http 提供给 App 与 Node。旧全局服务和完整桥接 mock 已移除，App 测试仅替换原生 callHandler。
- `src/node/` 拥有构建、生成、录制服务和 JSON 发布字段映射，`src/node/templates/html.ejs` 拥有 HTML 发布格式。`scripts/` 仅处理命令入口和退出码；`src/node/paths.ts` 统一定位真实项目根目录、源、模板和样本路径，`qysg.config.ts` 拥有公共构建配置。
- `src/node/run.ts` 拥有本地环境与严格回放，samples.ts 拥有初始导入/候选保存，record.ts 从种子调用相同操作，new.ts 拥有纯骨架和写入，cli.ts 负责参数/帮助/JSON，verify.ts 组合现有工具、执行与构建服务；不另建测试框架或站点解析流程。
- `src/node/evidence.ts` 拥有统一材料清单导入、显式冻结和独立正文预期核对，复用 samples 的目录保存和场景加载，verify 只组合其检查。该模块不依赖具体源，也不引入浏览器、模型或常驻服务。
- 内部跨目录导入统一使用 `package.json#imports` 的 `#src/*`，模块内使用相对导入；根配置作为现有入口保留相对引用。不另外维护 TS paths 或构建/测试 aliases，不增加逐目录聚合 index.ts。ESLint 拒绝 core 向 App、Node、站点的静态导入，以及 App/源到 Node 工具、源到 App 适配的静态导入。此约束不是完整依赖图检查或运行时沙箱。
- `tests/sources/`、`tests/app/`、`tests/node/` 按验证对象组织，`tests/types/` 保留定义互斥的编译期回归。
- `tests/fixtures/` 存放网页样本；`docs/reference/` 保留版本化上游资料，`docs/reviews/` 保留评估结论，RSP Specs 记录本项目稳定事实。具体导航见 [CONTEXT.md](../../CONTEXT.md)。

## Constraints
- 项目开发环境统一使用 Node.js 24、包清单固定的 pnpm 与现有锁文件；产物执行环境为 App WebView，不向书源运行时代码引入 Node 专属能力。
- `pnpm typecheck:runtime` 对 core、app、全部四源及 `tests/types/` 执行 strict 检查；`pnpm typecheck:tools` 覆盖 Node 服务、薄命令和 Node 测试，沿用基础非 strict 设置。两者不代表所有运行时测试均完成类型检查，构建也不能替代类型检查。
- 现有解析工具替代默认 jQuery 依赖；新增外部脚本应有明确消费需求。
- 录制命令会联网执行实际操作，必须按站点/操作授权；本地服务默认不联网，离线测试只消费已有样本。核心回归缺样本时失败，不静默跳过。生成的 recordings/imports 默认被 Git 忽略，不默认提交。
- 正式真实 fixture 位于 `tests/fixtures/<id>/`，四源默认源测试和正式 HTML 测试通过 `tests/sources/recorded.ts` 的显式清单核对同一独立事实，不依赖忽略目录或临时脚本。三源各有 search/info/chapter/content/find 的实录；非正文观察保存在 live.observations.json，核对首项书名/链接、详情书名与地址及完整目录的全部有序链接和标题，po18x 包含 9 页、178 章。原始观察采集与最终预期修正时间分别说明：alicesw 搜索书名在首次验收失败后，经独立 DOM 序号审计修正，不从解析结果反推，原观察/失败/审计保留；未知审计时间不补造。fqsk 保留 content-live 并纳入 content-live-462751 两个真实章节，分别关联两响应和浏览器正文预期；其他操作仍为历史样本。正式响应字节不变，场景记录摘要/来源/编码/已知采集时间，新增副本只保留必要响应头并省略冗余 Base64 body。默认 verify 同时发现真实与历史场景，非正文不冒充正文证据；--require-evidence 的既有边界不变。历史 fixture 和必要合成失败反例继续保留；这不证明其他书籍、站点当前状态或 App 实机可用。来源与验收范围见 [source-live-acceptance](../changes/source-live-acceptance.md)，fqsk 原章节采样与隐藏字符修复见 [operation-replay](../changes/source-devloop/operation-replay.md#fqsk-live-sample-evidence--2026-10-26)。
- `dist/` 是可重建产物；默认构建和显式 `--outdir` 均在完整候选通过后整目录替换，成功时移除旧输出的陈旧文件。输出必须为专用目录，不能指向符号链接、项目根目录/祖先，且与受保护的源码、工具、测试、文档、受管目录、配置及已发现源文件的实际路径不能相同或有祖先/后代重叠。输入和输出均按真实路径校验，源目录或单文件链接到仓库外时也适用。调用者须串行构建同一目标，不保证并发写入、断电恢复或跨文件系统事务。依赖、构建、离线测试、在线源验证和 App 验收各自证明不同边界。
- 正式 HTML 测试通过同一构建脚本的 `--outdir` 使用独立临时目录，核对默认 `dist/` 的内容及修改状态未变，并清理临时目录。构建故障测试在隔离小仓库中运行真实命令，只替代文件系统故障边界，不修改真实书源或默认输出。
