# Project Design: qysg

## Purpose
`@oevery/qysg-source-kit` 供独立 TypeScript 项目定义、测试和构建轻悦时光书源。App WebView 加载生成的 HTML，通过 JSON 索引导入。`sources/` 是通过包入口开发和验证的示例项目。

## Boundaries
- 仓库负责书源解析、共享 DOM/编码工具、JS 到原生桥接封装、静态产物构建和离线测试。
- App 负责原生 handler、网络执行、WebView、登录交互及阅读界面；站点负责在线内容与页面结构。仓库的 mock 或 fixture 不证明这些外部系统当前可用。
- 构建结果位于 `dist/`；本地构建只写产物。核心包构建先清理专属 `source-kit/dist/`，由版本标签发布到 npm，示例站点由 `main` 的 CI 在检查通过后构建并部署，触发条件见[自动交付](../../README.md#自动交付)。
- 仓库采用 [App 直接导出的书源规则说明](../../docs/reference/app/书源规则说明.md)，旧版通过 Git 追溯。项目支持范围见下节。

### App 能力边界

源能力由 [SourceMethods / SourceOperations](../../source-kit/src/types/source.ts) 定义。[App 安装器](../../source-kit/src/app/install.ts) 通过 [APP_OPERATIONS](../../source-kit/src/app/protocol.ts) 映射作者操作与 App 回调。可用原生行为以实际 App 证据为准。

| 范围 | 当前边界 |
| --- | --- |
| 作者操作 | `search`、`getBook`、`getChapters`、`getContent`、`getDiscoveryEntries`、`browse`、`getHelp`、`getLogin`、`login` 及下列可选回调。App 保留默认帮助，并提供返回 false 的默认 `callbackjs`，交由原生处理事件 |
| 筛选 | `getSearchFilter` → `filter`，`getDiscoveryFilter({ url })` → `findfilter(url)`。返回 URL、Base64 HTML 的 data URL 或空串 |
| 原生回调 | `shouldAllowNavigation({ url })` → `shouldOverrideUrlLoading`，返回原生布尔值，失败返回 `false`。`decryptImage({ url, imageBase64 })` → `imagedecrypt`，将 `Uint8Array` 转为数值数组，失败返回空数组 |
| 数据模型 | `Find.kind` 支持 `group`、`list`、`script`、`webview`、`select`、`input`、`button`。标题行使用空 URL，列表与脚本为 type 0，网页为 1，设置与按钮为 2–4。`LoginField` 支持 `button`、`text`、`password`。`Book` 支持 `downloadUrls`，`type` 为字符串，文档包含视频 `'4'` |
| 屏宽 | `ctx.screenWidth()` 调用无参 `getWidth`，原生不可用时返回 `undefined`，章末 SVG 使用默认宽度 |
| 半屏 | `ctx.browser.sheet({ url, title, html? })` 调用 `startBrowserDp(url, title)` 或 `startBrowserDpwithHtml(url, html, title)`。页面脚本独立运行 |
| 浏览器 | `ctx.browser.open` 调用 `openurl`，`start` 调用前台浏览器，`startHtml({ title, html })` 校验原生 `base64encode` 的返回格式后构造 data 页面并复用 `start` 回传，`load` 调用 `webview`，可选地址或源码捕获。`start({ intercept: true })` 和发现网页的 `intercept: true` 均要求 `shouldAllowNavigation` |
| 存储 | `ctx.cache` 提供源内字符串存储的读取、写入和删除。`getLoginInfo()` 隐藏 `LoginInfo` 键，将空值转为 `null`，将 JSON 返回为未知值。`ctx.cookie` 支持按 URL 读、写、删除及按名称读写单个 Cookie |

[发现构造](../../source-kit/src/core/find.ts)用 `find.group` 和 `find.list` 组合分类，省略宽度时列表项保留原生默认布局。`find.settings` 按字段名返回值，App 按标题保存选项文本或输入值。改标题会切换缓存键。字段标题在源内应唯一，避开 `LoginInfo` 和其他持久化键。缺失、空值和过期选项回退到声明默认值，桥接拒绝按运行时错误处理。[设置组](../../source-kit/src/core/settings.ts)在创建时固定字段和选项。同一组的网页确认与原生恢复依次提交，编辑期间可正常读取。重置仅删除本组标题键，返回回读验证后的值。下拉项编码为 `chars`，控件使用 `action` 和宽度 0 或 1，省略 url/js。

macOS 轻悦时光 2.2.1213（294）探测确认控件显示及动作即时读取。`ctx.refreshExplore()` 调用无参同名 handler。主发现页重取菜单，独立窗口未观察到同步重取，两者均未自动重新请求当前分类列表。后续请求重新读取设置，需要立即重载列表时提示手动刷新。V9.1 沿用旧列表地址时仍显示旧标签，换用独立地址后观察到新请求。验收以实际请求和缓存回读为准。

根入口的 `openSettings(ctx, group, options)` 与原生发现共用 `find.settings` 的标题键、选项文本和默认值。开关必须绑定二选一字段。声明面板时 ID 唯一且非空，每个字段须恰好分配一次。网页编辑草稿，使用本次打开的标记传回值。macOS 294 点击 ✓ 返回页面 HTML，点击 × 返回字符串 `"null"`。设置页将空返回和该字符串视为取消。网页与书源共用字段格式约束，书源复核字段、选项、格式和业务条件。条件判断读取同一份草稿。状态提示给出首个校验失败的字段名和原因。普通保存保留隐藏字段原值，恢复后继续编辑则以默认值为基准。提交前再次核对缓存，检测到变化时放弃覆盖。恢复删除本组键。多键写入或回读失败时，只尝试恢复本次修改且当前值仍匹配的键。原生写入超时提示重新核对，迟到成功仅在同一实例无后续写入且值匹配时尝试补偿。保存成功后单独请求刷新发现菜单。macOS 294 原生输入值可跨 App 重启读取。原生输入框首次未显示默认值，重开未回显已保存原文。网页设置的跨重启回显仍待验证。

`Login.select`、`callbackjs` 启用字段、购买和 TTS 保留待核实。全局缓存和阅读上下文尚无作者入口。P3b 实机已验证 `dp:` 气泡、Base64 与 URL SVG 的点击及两种半屏调用。封面选项、图片解密和其他客户端版本仍需实机核对。

书源通过 `ctx.http(url, options)` 请求完整地址，默认 GET，支持 HEAD 和 POST。保留 get、head、post 和 getWithSession。操作内可用 `ctx.http.create({ baseUrl, query, headers, session })` 绑定 HTTP(S) 前缀和默认值。请求与 `api.url(path, query)` 共用地址规则，前导斜杠保留前缀，完整地址限同源。先追加本次查询，再补缺失的默认参数。请求头忽略大小写，显式 undefined 移除继承项。

普通客户端和 `ctx.http` 均可按次传入 session，绑定会话的客户端拒绝覆盖。会话请求时，默认使用书源原点，线路书源可显式指定 session.origin。页面、请求目标及实际加载页面必须与所选 HTTPS 原点一致。携带请求头的显式线路游客回退禁止跟随重定向。在同源页面内读取指定 localStorage 键，以 Bearer 身份发起 GET 或 POST，仅返回状态码和文本。过滤调用方 Authorization。缺少身份时 GET 回退普通请求，启用 retryUnauthorizedAsGuest 时认证 GET 收到 401 也回退一次。POST 缺少身份报 session.required，禁止自动重发。Node 仅在离线回放时模拟会话 POST。

## Contracts

### 源定义与 App 出口

- 消费项目的 `src/<id>.ts` 或 `src/<id>/index.ts` 默认导出 `defineSource()` 定义。id 用于 HTML/JSON 文件名，只含字母数字、与路径中的 `<id>` 严格一致、两种入口统一按大小写不敏感判重，禁止 `all`；构建写候选前校验身份、必需元数据字符串与可选字段类型。
- 定义在 Node/浏览器均无注册或原生副作用。操作集中在 `operations`，定义工厂、构建、Node 执行与 App 安装检查未知键或非函数值。常见旧键的诊断包含替换建议。
- 有业务输入的作者操作使用 `(ctx, input)`，由适配器把原生位置参数转成具名输入。`search` 的 `env`、`getChapters` 的 `bookUrl`、`getContent` 的 `bookUrl` 与 `index` 保留 App 原值。App 适配器按操作返回 JSON 字符串、文本、布尔值或字节数值数组。`getLogin` 返回网页登录、表单描述或 `null`，分别映射为 URL、表单 JSON 或空串。
- [原生展示](../../source-kit/src/presentation/actions.ts) 的 `action` 将命名动作和字符串参数写入简介按钮或正文气泡。App 安装时在通知就绪前注册 `qysgAction`，只分派到当前源自己的 `actions`。缓存内容只能携带公开参数，处理器负责校验。半屏通过显式数据或页面自己的加载器获取内容。
- `/ui` 提供 Preact 组件。`Select` 复用 `Sheet`，选项按起始方向对齐，支持键盘选择和取消。设置选择项整行可点，列表标题与简介各一行，网格标题最多两行。站点文本通过 JSX 文本节点展示。`Tabs` 仅外层吸顶，面板首次可见才挂载，切换保留已访问面板和表单状态。`restoreScroll` 按面板记录滚动位置。`CommunityPage` 支持静态评论或动态分页，切换排序重新请求第一页，动态回复按父评论标识加载，收起再展开复用已加载内容，主评四行、回复三行折叠，正文和回复单操作靠右、双操作两端对齐。可选评分由只读 `Rating` 按满分比例展示，紧凑模式显示原始分值。单面板省略导航，设置校验失败时可定位到对应面板和字段。
- [独立页面](../../source-kit/src/app/page.ts)通过 `ctx.page.open` 或 `ctx.page.sheet` 打开。前台 `useSource()` 读取 JSON 输入及 `app.openBook`、`app.searchBooks`。前台复用请求、解析、源内缓存及原生桥接，独立创建 DOM 解析文档和内存。只有主源注册操作与发送 `CookieJar`。`openBook` 对应 `addbook(bookUrl)`，其返回值无法证明入架。`searchBooks` 对应 `searchbook(keyword)`。
- [浏览模板](../../source-kit/src/ui/browse/page.tsx)按查询隔离结果，确认筛选后回到第一页。单选通过 `filters` 传值，多选通过 `selections` 传数组。外部 `queryKey` 变化时保留有效筛选并重载。书源决定面板、周期及卡片扩展，非书籍列表通过 `PagedList` 指定去重键。组合搜索保留可用条件，独立搜索清空后恢复原列表和滚动位置。搜索和筛选吸顶，筛选抽屉单独滚动。默认和自定义卡片可共用页面级互斥的详情动作，慢调用和失败均有反馈。页码从 1 开始，追加按 `bookUrl` 去重，失败保留已有书籍。空关键词切换范围保留分页，有关键词时切换范围重新查询，作者点击、历史选择与表单提交共用范围和关键词。历史可选，范围和关键词一起保存到源内缓存。慢读期间按顺序合并用户操作，读取失败时仅更新本页记录。
- [展示格式](../../source-kit/src/app/output.ts)将 `{ html }` 简介转成 `@html: ` 前缀，将 `ImageReference` 转成 App 图片地址。[共享图片格式](../../source-kit/src/core/image.ts)中的 `contentImage()` 输出双引号 `src` 的正文标签，换行由正文决定。附加的 `headers`、`js`、`imageDecode` 使用标准 JSON。App 导出说明中的单引号示例在 P3b 实机上无法触发点击。保留原始 JSON 双引号，尖括号使用 JSON 转义。支持带选项的 Base64 图片，普通 URL 携带选项时需把逗号编码为 `%2C`。
- 内部执行区分原生拒绝、无效响应、非 2xx HTTP、解析/编码、分页/预算、请求不匹配、超时、取消、不支持能力和文件错误，保留源、操作、请求关联与可用根因。源检查页面特征及必需字段，正常空搜索仍返回数组。App 失败时保留空数组 JSON、空对象 JSON、空正文或登录 false 等兜底，通过 log 报告不含 URL、请求头、正文或异常消息的安全诊断。
- App 每次回调独立等待最多 60 秒，HTTP、会话和后台 WebView 共用回调剩余时间。前台浏览器与半屏交互暂停计时。超时只结束本地等待，迟到结果不能重新交付、触发后续请求或弹出提示。设置动作单次缓存等待上限为 3 秒，刷新发现菜单上限为 2 秒，两者最多使用剩余预算的一半，为回滚和提示留出时间。
- 同一安装实例复用内存缓存和请求序号。关闭 CookieJar 时，不同回调按方法、完整 URL、规范化后的请求头与跳转策略共享进行中的普通 GET、HEAD。响应头、诊断、状态检查和截止时间各自独立。请求结束或全部等待者离开后释放复用记录。自原生请求首次发起满 60 秒后，下一次调用重新发起请求，原有等待者继续按各自的截止时间等待。单个回调内的显式重复请求按次执行。带取消信号的请求、POST、会话与 WebView 独立执行。
- App 用原生界面展示普通加载失败，保留安全诊断。最终 401、缺少必需会话、429、设置和交互操作失败可提示。阅读权限等站点业务状态由源确认后调用 `ctx.notify`。每次操作至多一条，主动提示优先。除用户动作外，同一实例 15 秒内相同文案只显示一次。搜索仅 `env === 'searchone'` 可提示，登录检查、图片、过滤和导航回调静默。
- 原生 handler 名称、参数次序及序列化由 `app/bridge.ts` 和 `app/native.ts` 承担。项目公开方法名与 App 参考 JS 可以不同，调用原生边界时仍须遵守对应契约。
- 上游提醒 bookUrl/tocUrl/chapterId 地址参数直接携带 JSON 字符串在 iOS 18 以下可能失败，必要时使用 Base64；这是未实机核实的上游限制，不影响返回模型整体 JSON 序列化的 App 契约。
- 运行时将 `query` 和 POST 的 `body`、`form` 或 `json` 转成最终 URL 和请求体，再交给 transport。查询和默认表单使用 UTF-8，表单可明确选用 GBK，空字符串保留，`undefined` 省略，元组数组按顺序保留重复键。现有查询串及原始 `body` 保持输入字节。三种请求体互斥，JSON 默认使用 `application/json; charset=utf-8`。HTTP 头以大小写不敏感方式合并，显式 `contentType` 优先于头，表单缺省为 `application/x-www-form-urlencoded`。仅 HTTP(S) 合成默认 Origin/Referer。
- `followRedirects` 和 `throwOnHttpError` 分别控制跟随跳转和非 2xx 检查，均默认为 `true`。显式关闭状态检查后可读取 3xx 的状态和 `Location`。完整 HTTP 响应须满足传输字段类型，缺失或无效字段报告 `response`。WebView 会话读取只要求状态与文本。
- App 安装器先建立服务、默认或源级帮助及已实现函数，再执行平台就绪通知；已就绪时立即通知，延迟平台事件只通知一次。
- 内部调试类别为 list/info/chapter/content，list 覆盖显式选择的搜索或发现列表；App 安装边界映射成 text handler 的 0/1/2/3。省略类别时不输出，也不按操作自动推断。
- 平台 SDK 隐藏原生位置参数和桥接细节。App 安装器注入严格服务，运行时将服务拒绝关联到操作，App 回调按各自返回协议兜底。Node 上下文缺少对应服务时报告 `unsupported`，测试可通过 `createRuntime` 注入。表单数据形状错误由源校验，缓存中非空文本解析失败报告 `parse`。`ctx.cache.memory` 跨同一运行时的操作复用，每个新运行时独立。
- `core/parsing/` 按 books、chapters、content 归属可选书籍字段、书单映射、目录提取与分页、正文提取与副本清理；不另设宽泛 composition/parsing 文件，不引入规则解释器或猜测站点结构。书名/地址缺失策略由调用者显式选择，页面容器、目录地址及站点特殊逻辑仍由源负责。分页保留页数限制、防循环、地址去重与连续索引。
- `bookList` 用 `container` 检查页面标记，用可选的 `within` 限定条目查找范围。范围为空列表合法，缺标记或范围报告 `containerField`，缺条目字段按源选择的 skip/error 处理。`createBookDetail` 检查书名、书籍地址和目录地址，回退由源决定。HTML 与 JSON 目录可共用 `createChapter` 的字段缺省值和索引。单页与分页目录保留各自校验、去重、循环及预算规则。
- 页面入口 `requestPage` 和 `fetchPage` 共用普通 HTTP 的 GET、POST 选项，另支持 `debugType`，兼容小写 `get` 和 `post`。默认 GET，提交 `json`、`form` 或 `body` 须显式指定 `method: 'POST'`。`requestPage` 同时提供响应。作者响应使用 `text` 和 `bodyBase64`，App 传输和版本 1 场景保留其 `data` 和 `body`。`ctx.parseJson` 返回未知值，语法错误关联被解析响应的请求，业务字段由源验证。生成器复用这些入口，未完成实现仍保留 `implementation.todo`。

### 本地执行与回放

- App 与 Node 共用运行时和源操作，不另写本地请求算法；每次本地运行通过上下文注入独立 DOM，不安装共享全局 HTTP/DOM。Node 默认离线，不用普通 fetch 模拟 WebView 登录、过盾或特殊协议。
- 本地单请求等待、整个操作截止和目录页数预算默认为 10000ms、30000ms、100，调用者可显式调整，报告包含生效值。取消/超时后停止后续请求和成功提交，忽略迟到结果，清理本地计时器、监听与 DOM；不能据此声称原生或不合作传输已经中止。同步死循环不在抢占保证内。
- 录制按请求发起顺序保存响应，冻结保留 POST 的 `dynamicBody` 标记。回放严格匹配源、操作输入、方法、已编码 URL/body、规范化请求头、重定向策略和次序。仅场景明确标记 `dynamicBody: true` 的 POST 忽略 body。意外请求、缺响应或未消费响应均失败，不回退到网络。
- WebView 正文场景用 `webview` 交换关联渲染后 DOM，按地址、请求头和顺序匹配。Node 和生成 HTML 都在样本上执行书源同步脚本。联网录制仍依赖实际浏览器采样。
- 版本 1 场景与执行报告保留原有操作名，场景输入保留位置数组。Node 复用位置参数映射调用作者操作，原清单、请求指纹与独立预期继续使用。验证器将本地结果转成 App 形态后，再与生成 HTML 的输出比较。

### 样本与证据

- 已有材料可直接用于书源开发。只有新行为需要长期回归时才固定 fixture。Chrome DevTools CLI 负责浏览器采样。Node 的 `record` 从 `tests/seeds/<id>.ts` 的默认导出取得种子并调用实际源操作，分别保存成功场景或失败候选。两种材料都需要独立观察来判断解析是否正确。
- `import` 可在源实现前离线接收 HTML 或 evidence v1 清单。响应、DOM、转换材料及来源分别记录；未知信息留空，历史响应配合成请求时须标明。部分材料可保留为候选，已列文件的路径越界、缺失、摘要或来源冲突均失败。SHA-256 校验文件关联与完整性，来源由采集者声明。
- `fixture --preview` 只检查。冻结时独占创建响应与独立预期，最后发布完整场景，拒绝覆盖和大小写冲突。冻结保留响应字节；`response.fileEncoding` 描述文件编码，缺省 UTF-8，原始 GBK 须显式标注。重新录制则保存解码后的 UTF-8 文本。输入须先脱敏，工具只过滤已知凭据响应头。
- 消费项目将正式场景放入 `tests/fixtures/<id>/`。独立预期和请求来源可追溯，必需样本缺失应使回归失败。文件格式及示例项目的覆盖范围见[样本指南](../../docs/guides/fixtures.md)。

### 开发命令与验证

- 本地与 CI 使用 `pnpm check` 依次运行 ESLint、`pnpm typecheck` 和离线测试。运行时按 ES2022 和 DOM 严格检查，隔离 Node 全局类型。根配置通过项目引用关联运行时和工具。工具、项目配置和执行测试使用 Node 类型并开启 strict，SDK 声明构建使用工具配置。Chrome 回归单独运行 `pnpm test:browser`。
- ESLint 检查 TS 与 TSX 的模块方向、宿主全局访问、Preact Hooks 及基础 JSX 可访问性。主源通过 SDK 根入口使用运行时，通过 `pages` 声明页面。`/ui` 在主源中仅允许类型引用。前台 TSX 和 `pages/` 内的 TS 模块可以使用 Preact、`/ui` 和 DOM。静态导入、转导出、字面量动态导入与内联类型引用遵循相同的模块边界。原生桥接由 App 适配层负责。依赖 WebView 同源会话的评论请求在调用处注明。
- 消费项目通过 `export default defineConfig({ baseUrl, sourceDefaults, ... })` 配置。`baseUrl` 需为 HTTP(S) 托管地址，允许路径前缀，须省略凭据、查询串及片段。构建以规范化地址生成订阅链接。`sourceDefaults` 仅定义共享元数据，源提供身份并可显式覆盖标量，`scripts` 按源在前、项目在后合并。`homepage` 缺省为空，`timezone` 缺省 `Asia/Shanghai`，`defaultUserAgent` 缺省使用库内 UA。命令和构建共用配置归一化，显式请求头优先。没有配置文件时，单独的 Node 运行和录制可使用库内 UA，构建需要有效项目配置。
- `source inspect <id> --json` 输出入口、页面声明、动作和操作名。页面构建错误使用 `page.*` 诊断，`source verify --details` 提供可定位的相对路径和失败阶段。
- `source replay <场景文件>` 从既有清单取得源、操作和输入，始终离线。`source run` 和单次 `source record` 接收作者操作名与具名 JSON，有场景时须精确匹配输入。批量录制在执行该源前先校验种子的作者操作名及具名输入。显式指定书源时，种子文件缺失或无法加载会报告 `testSeeds.file`。全量录制跳过未配置种子的源。Node 命令仅允许读取操作。`source help` 列出受支持的操作及输入字段。
- `new` 的预览与写入共用骨架。创建时校验源身份、元数据、请求方法和能力开关，拒绝已有文件和大小写冲突。未实现的操作保留 `implementation.todo`。详情必须校验书名与目录地址，使用书籍地址回退前须确认该页确实提供目录。
- `verify <id>` 在本仓库运行两套类型检查，独立项目可只提供 `tsconfig.json`。随后汇总类型检查、目标源测试、场景回放和实际 HTML 的装配、请求与序列化检查。`--scenario` 只缩小回放及相应出口检查；构建仍在临时目录生成全部源。默认 `dist/` 和历史样本保持原样。
- 缺测试、缺场景、空测试或跳过必要检查均非通过。默认报告缺失或不支持的独立预期；`--require-evidence` 要求每个所选场景有完整实录和可执行的独立预期。严格模式下证据不全为 `incomplete`，摘要或结果不符为 `failed`。
- CLI 默认输出版本化摘要和安全诊断；`--details` 可含解析结果与脱敏的请求匹配信息。外部检查各限 30 秒，App 异步检查使用操作预算；同步代码与完整构建无强制抢占保证。`passed` 退出 0，`incomplete` 或 `failed` 退出 1，验证取消退出 130。

### 编码与站点解析

- `encodeUtf8` 和 `decodeUtf8` 在书源缺少 TextEncoder 或 TextDecoder 时使用 URI 内建函数处理 UTF-8。App 缺少 TextDecoder 时，GBK 表单通过原生 `utf8ToGbkUrlEncoded` 转换双字节字符并核验字节结构。同步 GBK 非 ASCII 编码仍需支持 GBK 的 TextDecoder。
- `decodeBase64` 校验标准 Base64 格式并返回字节，`decodeBase64Utf8` 另做严格 UTF-8 解码。
- UTF-8/GBK 编码拒绝不可表示字符和非法代理字符，不静默删除；旧编码标签签名保留，其他目标或非 UTF-8 源参数明确拒绝，不承诺全编码支持。网络响应按声明字符集严格解码，已知字符集和原始字节可随响应记录。
- `parsePage` 清理 script/style 后使用宿主 DOM，不提供通用安全净化或沙箱。正文按容器与启发式过滤，隐藏节点、动态正文识别与独立预期仍由源负责。正文提取默认在图片后换行，`imageLayout: 'preserve'` 跟随段落和换行标签，`'block'` 使插图独立成段。可用 `baseUrl` 补全地址、`image.attributes` 指定属性优先级、`image.resolve` 筛选或构造可信图片参数。`image: false` 跳过图片。正文文本中的伪造图片标签按文字处理。
- Q 文本读取去掉前后空白，属性 fallback 取首个非空原值。相对地址使用源选定的基准，分页目录省略基准时使用当前请求页。`resolvePagination` 可替换 `{{page}}` 模板，或在绝对 URL 中更新指定查询字段。

### 构建与输出

- 生产构建用 Vite 压缩主源、独立页面和导入页资源。首页和各单源页内联同一次编译的公共样式与复制脚本。EJS 在插值前清理模板空白，单源和合集 JSON 紧凑输出。会话和正文 WebView 脚本必须能在独立上下文同步执行，动态参数通过 JSON 传递，保留会话回放标记。
- `defineSource({ pages: { browse: './browse.tsx' } })` 按源入口解析相对路径。页面名约束内联操作和动作。开发、热更新和交付共用解析后的页面表，工作台通过真实主源动作或直接挂载预览。每个页面默认导出 Preact 组件。构建服务使用 Vite 在内存中编译源内页面和主源，内联样式和脚本，拒绝外部模块和额外文件。两侧依赖受种子隔离和输出目录保护。
- 页面通过 `theme.mode` 选择明暗或跟随系统。浏览页、设置、评论和工作台复用一套 `--qysg-*` 样式变量和原生控件类。页面可按容器覆盖变量。列表简介显示一行，整行打开详情，作者搜索独立触发。
- 源元数据与默认值合并后打包显式 App 入口，HTML 保留完整 ES2017 IIFE。JSON 映射发布字段，特殊字符逐字往返，引用 `baseUrl` 下对应 HTML。录制种子属于 Node，构建拒绝书源内嵌的 `testSeeds` 和 App 对种子模块的导入。
- 输出须包含全部已发现源的 `dist/html/<id>.html`、`dist/json/<id>.json` 及 `dist/json/all.json`；空源集、任一源失败或候选校验失败非零退出，不发布部分合集。
- `dist/index.html` 汇总书源名称、作者与统一构建时间，单源 HTML 展示对应基础信息。首页与单源页通过相对路径往返。首页仅在 `homepage` 有值时显示项目主页入口。
- `cleanUrls` 默认为 `false`。托管服务支持无后缀 HTML 路径时可启用。单源和合集 JSON 的 `html` 字段以及首页的书源链接随之省略 `.html`，单源页通过 `../` 返回首页。通过 `file:` 预览时，页面脚本将站内链接切换到实际文件名。
- 查看和复制单源或全部 JSON 时均使用 `baseUrl` 下的发布地址。查看 JSON 和访问项目主页在新窗口或标签页打开。复制失败时显示并选中地址供手动复制。页面不使用未确认的 URL Scheme、不自动导入或调用书源操作。展示与复制逻辑不改变 App 函数注册和原生就绪契约。
- 同进程每次构建均读取配置、源及依赖的最新内容；发布前校验完整文件集合、JSON 及模板中包含本次完整 bundle 的无属性内联入口，注释脚本不算入口。
- 完整候选通过后才整目录替换默认输出或 --outdir，成功清除陈旧文件；切换失败先尝试恢复旧目录，恢复也失败时保留备份并报告位置。构建服务不退出进程，入口负责退出码；成功后的临时清理失败仅警告。
- 输出必须专用，禁止符号链接、项目根目录/祖先，并与受保护的源码、工具、测试、文档、受管目录、配置、已发现源、实际编译输入和录制种子的真实路径无相同或祖先/后代重叠。同级工作区项目受保护，可指定其独立 `dist` 目录。保护在切换前仍适用，覆盖嵌套链接及仓库外输入。
- 同一目标由调用者串行构建，不保证并发写入、断电恢复或跨文件系统事务。

## Structure

- 单包由 tsdown 按模块输出，根入口导出作者 API、原生展示与纯类型，`/ui` 提供可选 Preact 组件，`/vite` 导出插件与预览源发现能力，`/testing` 导出离线测试工具。`core/` 共享运行时独立于站点、UI、App 和 Node。`presentation/` 负责原生展示与设置提交，`ui/index.ts` 汇总组件和页面，`/cli` 提供命令入口。App 层负责注册、桥接与序列化，Node 层负责 CLI、回放及构建，两者使用同一份操作定义。Valibot 仅由 Node 的配置、构建元数据和具名入参校验使用，App 入口与书源运行时无需加载它。
- `qysg` 从消费项目读取书源入口和 `qysg.config.ts`，模板随库分发。部署地址、默认元数据、帮助主页、UA 和时区由消费项目配置。仓内示例使用相同布局，其站点行为与回归见[示例说明](../../sources/README.md)。

## Constraints
- 使用 Node.js 24、包清单固定的 pnpm 与现有锁文件。App WebView 产物不引入 Node 专属能力，默认不依赖远程 jQuery；新增外部脚本需要具体消费场景。
- 离线验证只覆盖所选样本及本地 App 契约。站点当前行为和 App 实机结果分别验收；构建与类型检查各自执行。
