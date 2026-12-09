# Project Design: qysg

## Purpose
`@oevery/qysg-source-kit` 供独立 TypeScript 项目定义、测试和构建轻悦时光书源。App WebView 加载生成的 HTML，通过 JSON 索引导入。`sources/` 是通过包入口开发和验证的示例项目。

## Boundaries
- 仓库负责书源解析、共享 DOM/编码工具、JS 到原生桥接封装、静态产物构建和离线测试。
- App 负责原生 handler、网络执行、WebView、登录交互及阅读界面；站点负责在线内容与页面结构。仓库的 mock 或 fixture 不证明这些外部系统当前可用。
- 构建结果位于 `dist/`；本地构建只写产物。核心包由版本标签发布到 npm，示例站点由 `main` 的独立部署工作流交付，触发条件见[自动交付](../../README.md#自动交付)。
- 仓库采用 [App 直接导出的书源规则说明](../../docs/reference/app/书源规则说明.md)，旧版通过 Git 追溯。项目支持范围见下节。

### App 能力边界

源能力由 [SourceMethods / SourceOperations](../../source-kit/src/types/source.ts) 定义，经 [App 安装器](../../source-kit/src/app/install.ts) 注册；[App 类型或名称列表](../../source-kit/src/app/protocol.ts)中出现某个函数，不等于源已可实现或原生已验收。

| 范围 | 当前边界 |
| --- | --- |
| 内部操作 | search、info、chapter、content、getfinds、find、gethelp、getloginurl、login；源按需实现，App 保留默认帮助 |
| 其他 App 函数 | pay、imagedecrypt、shouldOverrideUrlLoading、getttsurl 仅保留 App 类型与名称，未纳入 operations；imagedecrypt 仍为 `Promise<any>`，不保证字节数组约束 |
| 筛选与事件 | filter、findfilter、callbackjs 无源操作类型和安装入口 |
| 数据模型 | `Find` 仅支持 `type` 为 0 或 1，`Login` 仅支持 `button`、`text` 和 `password`，`Book` 未声明 `downloadUrls`，`Book.type` 为 `string` |
| 原生桥接 | 仅覆盖已有封装；额外缓存、阅读上下文、媒体、朗读和段评须逐项核对，方法别名和空值兜底不代表完整契约 |

事件启用字段、select 选项、部分原生返回结构、各方法的前台 WebView/书源/TTS 适用范围，以及新控件和特殊协议行为仍待核实；不从示例、空值兜底或原文大小写疑点补造模型。本地类型、传参和纯文字回归不证明这些能力或图片/段评布局已实机通过。

`ctx.http.getWithSession` 在书源所属的 HTTPS 站点页面内读取指定 localStorage 键并发送同源 GET，只向书源返回状态码与响应文本。没有会话时使用普通 GET；允许游客阅读的调用可选择在认证请求返回 401 后重试一次匿名请求。离线场景通过普通 transport 回放。

## Contracts

### 源定义与 App 出口

- 消费项目的 `src/<id>.ts` 默认导出 `defineSource()` 定义。id 用于 HTML/JSON 文件名，只含字母数字、与源文件名严格一致、大小写不敏感判重，禁止 `all`；构建写候选前校验身份、必需元数据字符串与可选字段类型。
- 定义在 Node/浏览器均无注册或原生副作用，只接受 operations，不允许混入旧顶层函数配置或全局服务。App 显式安装全局出口，可调用类型与注册列表保持一致。
- operations 通过调用级上下文使用 HTTP 和页面工具，搜索/详情/目录/发现返回内部模型，正文返回字符串；App 适配层负责协议序列化和兼容兜底。search 的 env、chapter 的 bookurl、content 的 bookurl/index 原样透传，未知 env 可用。
- 内部执行区分原生拒绝、无效响应、非 2xx HTTP、解析/编码、分页/预算、请求不匹配、超时、取消、不支持能力和文件错误，保留源、操作、请求关联与可用根因。源检查页面特征及必需字段，正常空搜索仍返回数组。App 失败时保留空数组 JSON、空对象 JSON、空正文或登录 false 等兜底，通过 log 报告不含 URL、请求头、正文或异常消息的安全诊断，不承诺 UI 已区分错误。
- 原生 handler 名称、参数次序及序列化由 `source-kit/src/app/bridge.ts` 承担。项目公开方法名与 App 参考 JS 可以不同，调用原生边界时仍须遵守对应契约。
- 上游提醒 bookUrl/tocUrl/chapterId 地址参数直接携带 JSON 字符串在 iOS 18 以下可能失败，必要时使用 Base64；这是未实机核实的上游限制，不影响返回模型整体 JSON 序列化的 App 契约。
- `getBuildNumber()` 原样返回原生 buildNumber，不自动归一化。上游提到大于 1000 去首位及 iOS TestFlight 显示版本可能不变，版本比较须核实约定，不能仅依赖显示版本。
- HTTP 头以大小写不敏感方式合并，显式头优先于默认值；POST 的显式 contentType 选项优先于头并同步到原生参数。仅普通 HTTP(S) URL 合成默认 Origin/Referer；http2/https2 原样传原生，不合成伪 null 来源。原生网络行为另行验收。
- App 安装器先建立服务、默认或源级帮助及已实现函数，再执行平台就绪通知；已就绪时立即通知，延迟平台事件只通知一次。
- 内部调试类别为 list/info/chapter/content，list 覆盖显式选择的搜索或发现列表；原生数值与映射只由 App 持有。安装边界映射成 text handler 的 0/1/2/3，FlutterJSBridge.text 保留旧数值入口。省略类别不输出，不按操作自动推断，也不增加调试事件。
- 平台 SDK 与解析组合分属独立方向：`app/native.ts` 的命名参数浏览器入口隐藏原生位置参数并抛出带安全诊断的 BridgeError；旧桥接入口保留历史兜底。安装器为 Cache/Cookie 选择严格失败模式，runtime 将服务拒绝关联到操作，App 出口仍兼容兜底。`ctx.cache.get/set` 访问 App 字符串存储，读取返回 `null` 表示未命中。`ctx.cache.memory` 跨同一运行时的操作复用，每个新运行时独立。
- `source-kit/parsing/` 按 books、chapters、content 归属可选书籍字段、书单映射、发现分组、目录提取与分页、正文提取与副本清理；不另设宽泛 composition/parsing 文件，不引入规则解释器或猜测站点结构。书名/地址缺失策略由调用者显式选择，页面容器、目录地址及站点特殊逻辑仍由源负责。分页保留页数限制、防循环、地址去重与连续索引。
- 书单组合在同一流程中检查源指定容器、选择条目并执行原有 skip/error 策略；containerField 明确容器诊断，error 要求 itemField 明确条目诊断，skip 无须条目字段，不隐藏诊断默认值。容器存在的空列表合法。单页/分页共用目录提取，分别保留原始链接非空、逐条名称与有效结果非空、仅分页容器检查三种既有边界，不把空中间页改判失败。正文组合统一选择器或解码片段的选取和副本清理，特殊动态正文的标记及回退仍归站点。
- `requestPage` 组合 GET/POST 请求与页面解析，同时保留原响应供特殊正文提取；`fetchPage` 复用该入口。脚本仍不执行。生成器示例复用组合函数，解析与登录未完成时保留 implementation.todo。

### 本地执行与回放

- App 与 Node 共用运行时和源操作，不另写本地请求算法；每次本地运行通过上下文注入独立 DOM，不安装共享全局 HTTP/DOM。Node 默认离线，不用普通 fetch 模拟 WebView 登录、过盾或特殊协议。
- 本地单请求等待、整个操作截止和目录页数预算默认为 10000ms、30000ms、100，调用者可显式调整，报告包含生效值。取消/超时后停止后续请求和成功提交，忽略迟到结果，清理本地计时器、监听与 DOM；不能据此声称原生或不合作传输已经中止。同步死循环不在抢占保证内。
- 回放严格匹配源、操作输入、方法、已编码 URL/body、规范化请求头和次序；意外请求、缺响应或未消费响应均失败，不回退到网络。

### 样本与证据

- 已有材料可直接用于书源开发。只有新行为需要长期回归时才固定 fixture。Chrome DevTools CLI 负责浏览器采样；Node 的 `record` 从 `testSeeds` 调用实际源操作，分别保存成功场景或失败候选。两种材料都需要独立观察来判断解析是否正确。
- `import` 可在源实现前离线接收 HTML 或 evidence v1 清单。响应、DOM、转换材料及来源分别记录；未知信息留空，历史响应配合成请求时须标明。部分材料可保留为候选，已列文件的路径越界、缺失、摘要或来源冲突均失败。SHA-256 校验文件关联与完整性，来源由采集者声明。
- `fixture --preview` 只检查。冻结时独占创建响应与独立预期，最后发布完整场景，拒绝覆盖和大小写冲突。冻结保留响应字节；`response.fileEncoding` 描述文件编码，缺省 UTF-8，原始 GBK 须显式标注。重新录制则保存解码后的 UTF-8 文本。输入须先脱敏，工具只过滤已知凭据响应头。
- 消费项目将正式场景放入 `tests/fixtures/<id>/`。独立预期和请求来源可追溯，必需样本缺失应使回归失败。文件格式及示例项目的覆盖范围见[样本指南](../../docs/guides/fixtures.md)。

### 开发命令与验证

- `new` 的预览与写入共用骨架。创建时校验源身份、元数据、请求方法和能力开关，拒绝已有文件和大小写冲突。未实现的操作保留 `implementation.todo`。详情必须校验书名与目录地址，使用书籍地址回退前须确认该页确实提供目录。
- `verify <id>` 在本仓库运行两套类型检查，独立项目可只提供 `tsconfig.json`。随后汇总类型检查、目标源测试、场景回放和实际 HTML 的装配、请求与序列化检查。`--scenario` 只缩小回放及相应出口检查；构建仍在临时目录生成全部源。默认 `dist/` 和历史样本保持原样。
- 缺测试、缺场景、空测试或跳过必要检查均非通过。默认报告缺失或不支持的独立预期；`--require-evidence` 要求每个所选场景有完整实录和可执行的独立预期。严格模式下证据不全为 `incomplete`，摘要或结果不符为 `failed`。
- CLI 默认输出版本化摘要和安全诊断；`--details` 可含解析结果与脱敏的请求匹配信息。外部检查各限 30 秒，App 异步检查使用操作预算；同步代码与完整构建无强制抢占保证。`passed` 退出 0，`incomplete` 或 `failed` 退出 1，验证取消退出 130。

### 编码与站点解析

- UTF-8/GBK 编码拒绝不可表示字符和非法代理字符，不静默删除；旧编码标签签名保留，其他目标或非 UTF-8 源参数明确拒绝，不承诺全编码支持。网络响应按声明字符集严格解码，已知字符集和原始字节可随响应记录。
- `parsePage` 清理 script/style 后使用宿主 DOM，不提供通用安全净化或沙箱；正文提取按容器与启发式过滤，不保证去除任意广告或判断 CSS 可见性，隐藏节点与独立预期仍由源负责。`extractContent` 保留段落/换行并在图片后换行；上游同行图片有段评语义，图片源须另验布局。
- Q 的文本读取已 trim；属性 fallback 取首个非空原值，不额外 trim；地址读取使用显式基准和原 resolveUrl 规则，不推测站点地址。站点自行指定字段、基准地址及回退规则。

### 构建与输出

- 源元数据与默认值合并后打包显式 App 入口，HTML 保留完整 ES2017 IIFE；JSON 显式映射发布字段、特殊字符逐字往返，引用 `BASE_URL` 下对应 HTML，不发布 testSeeds。
- 输出须包含全部已发现源的 `dist/html/<id>.html`、`dist/json/<id>.json` 及 `dist/json/all.json`；空源集、任一源失败或候选校验失败非零退出，不发布部分合集。
- `dist/index.html` 汇总书源名称、作者与统一构建时间；单源 HTML 展示对应基础信息。页面提供 `BASE_URL` 下的单源及全部 JSON 导入链接，复制失败时选中地址供手动复制，不使用未确认的 URL Scheme、不自动导入或调用书源操作。展示与复制逻辑不改变 App 函数注册和原生就绪契约。
- 同进程每次构建均读取配置、源及依赖的最新内容；发布前校验完整文件集合、JSON 及模板中包含本次完整 bundle 的无属性内联入口，注释脚本不算入口。
- 完整候选通过后才整目录替换默认输出或 --outdir，成功清除陈旧文件；切换失败先尝试恢复旧目录，恢复也失败时保留备份并报告位置。构建服务不退出进程，入口负责退出码；成功后的临时清理失败仅警告。
- 输出必须专用，禁止符号链接、项目根目录/祖先，并与受保护的源码、工具、测试、文档、受管目录、配置、已发现源和实际编译输入的真实路径无相同或祖先/后代重叠。保护在切换前仍适用，覆盖嵌套链接及仓库外输入。
- 同一目标由调用者串行构建，不保证并发写入、断电恢复或跨文件系统事务。

## Structure

- 包根入口导出作者 API 与纯类型，`/testing` 导出离线测试工具。共享运行时独立于站点、App 和 Node。App 层负责注册、桥接与序列化，Node 层负责 CLI、回放及构建，两者使用同一份操作定义。
- `qysg` 从消费项目读取 `src/<id>.ts` 和 `qysg.config.ts`，模板随库分发。部署地址、默认元数据、帮助主页、UA 和时区由消费项目配置。仓内示例使用相同布局，其站点行为与回归见[示例说明](../../sources/README.md)。

## Constraints
- 使用 Node.js 24、包清单固定的 pnpm 与现有锁文件。App WebView 产物不引入 Node 专属能力，默认不依赖远程 jQuery；新增外部脚本需要具体消费场景。
- 离线验证只覆盖所选样本及本地 App 契约。站点当前行为和 App 实机结果分别验收；构建与类型检查各自执行。
