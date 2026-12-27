# 书源运行时

[项目边界与原生能力](design.md#app-能力边界) · [页面运行时](ui.md) · [Node 回放](tooling.md#本地执行与回放)

## Contracts

### 源定义与 App 出口

- 消费项目的 `src/<id>.ts` 或 `src/<id>/index.ts` 默认导出 `defineSource()` 定义。id 用于 HTML/JSON 文件名，只含字母数字、与路径中的 `<id>` 严格一致、两种入口统一按大小写不敏感判重，禁止 `all`；构建写候选前校验身份、必需元数据字符串与可选字段类型。
- 定义在 Node/浏览器均无注册或原生副作用。操作集中在 `operations`，定义工厂、构建、Node 执行与 App 安装检查未知键或非函数值。常见旧键的诊断包含替换建议。
- 有业务输入的作者操作使用 `(ctx, input)`，由适配器把原生位置参数转成具名输入。`search` 的 `env`、`getChapters` 的 `bookUrl`、`getContent` 的 `bookUrl` 与 `index` 保留 App 原值。App 适配器按操作返回 JSON 字符串、文本、布尔值或字节数值数组。`getLogin` 返回网页登录、表单描述或 `null`，分别映射为 URL、表单 JSON 或空串。
- 原生 handler 名称、参数次序及序列化由 `app/bridge.ts` 和 `app/native.ts` 承担。项目公开方法名与 App 参考 JS 可以不同，调用原生边界时仍须遵守对应契约。
- App 安装器先建立服务、默认或源级帮助及已实现函数，再执行平台就绪通知；已就绪时立即通知，延迟平台事件只通知一次。
- 内部调试类别为 list/info/chapter/content，list 覆盖显式选择的搜索或发现列表；App 安装边界映射成 text handler 的 0/1/2/3。省略类别时不输出，也不按操作自动推断。
- 平台 SDK 隐藏原生位置参数和桥接细节。App 安装器注入严格服务，运行时将服务拒绝关联到操作，App 回调按各自返回协议兜底。Node 上下文缺少对应服务时报告 `unsupported`，测试可通过 `createRuntime` 注入。表单数据形状错误由源校验，缓存中非空文本解析失败报告 `parse`。`ctx.cache.memory` 跨同一运行时的操作复用，每个新运行时独立。
- 上游提醒 bookUrl/tocUrl/chapterId 地址参数直接携带 JSON 字符串在 iOS 18 以下可能失败，必要时使用 Base64；这是未实机核实的上游限制，不影响返回模型整体 JSON 序列化的 App 契约。

### 失败、预算与反馈

- 同一 [App 主源安装实例](../../source-kit/src/app/install.ts) 同时只允许一次全屏请求。`ctx.browser.start`（含导航拦截）、`ctx.browser.startHtml` 和经后者打开的 `ctx.page.open` 共用占用状态。内嵌 HTML 从编码开始占用，编码受回调时限约束。原生正常返回、取消或启动失败后释放。占用期间的新请求以 `operation / browser.busy` 拒绝，沿用下述提示规则。
- 全屏占用期间，`ctx.page.sheet` 和 `ctx.browser.sheet` 同样以 `browser.busy` 拒绝，避免退出全屏后补弹。半屏自身不占用全屏位置。原生发现直开、书籍详情、外部 URL 和后台 WebView 独立运行。保护限于进入同一安装实例的 JS 调用，原生层延后派发的动作和其他实例各自处理。
- 按钮启动的全屏仍在显示时，Mac 和 Android 的原生调用可能在约 60 秒后失败。`ctx.page.open` 生成的页面从开页满 55 秒起每秒向本次打开专属的源内缓存键写入时间戳。原生调用失败且[心跳](../../source-kit/src/app/fullscreen.ts)有效时，`ctx.page.open` 以 `timeout / browser.startHtml.detached` 结束。列表可继续浏览，设置页按[设置提交](ui.md#设置提交)提示重新打开。
- 原生等待期间直接判断占用。超时后，主源仅在新全屏或半屏请求到达时读取一次心跳。请求到达时心跳仍在 3 秒有效期内、读取失败或占用状态改变，均拒绝本次请求。过期后再次点击才清理旧键并开页。页面冻结或缓存持续不可用也可能触发过期。外部网页与直接传入的 HTML 沿用原生调用生命周期。
- 内部执行区分原生拒绝、无效响应、非 2xx HTTP、解析/编码、分页/预算、请求不匹配、超时、取消、不支持能力和文件错误，保留源、操作、请求关联与可用根因。源检查页面特征及必需字段，正常空搜索仍返回数组。App 失败时保留空数组 JSON、空对象 JSON、空正文或登录 false 等兜底，通过 log 报告不含 URL、请求头、正文或异常消息的安全诊断。
- App 每次回调独立等待最多 60 秒，HTTP、会话和后台 WebView 共用回调剩余时间。前台浏览器与半屏交互暂停计时。超时只结束本地等待，迟到结果不能重新交付、触发后续请求或弹出提示。设置动作单次缓存等待上限为 3 秒，刷新发现菜单上限为 2 秒，两者最多使用剩余预算的一半，为回滚和提示留出时间。
- App 用原生界面展示普通加载失败，保留安全诊断。最终 401、缺少必需会话、429、设置和交互操作失败可提示。阅读权限等站点业务状态由源确认后调用 `ctx.notify`。每次操作至多一条，主动提示优先。除用户动作外，同一实例 15 秒内相同文案只显示一次。搜索仅 `env === 'searchone'` 可提示，登录检查、图片、过滤和导航回调静默。

### 状态与并发

- 在模块顶层用 `defineStore(id, { state, persist? })` 定义状态。用当前操作的 `await useStore(ctx, scope?)` 取得只读视图。同一定义、运行实例和作用域共享初始化、状态与提交队列。省略作用域时使用空串。每次回调沿用自己的预算。实例内存的生命周期取决于宿主，主源与独立页面各自持有内存。
- 默认仅使用内存。配置 `persist.pick` 后，首次访问从源内 Cache 恢复选中的 JSON 字段。键由 Store ID 和作用域区分，版本默认 1。快照缺失或版本变化使用默认值。SDK 检查快照结构，选中字段可在联合类型内改变取值类型，业务校验归站点。结构异常报告 `parse / store.snapshot`，可重读或通过定义上的 `useStore.$reset(ctx, scope?)` 显式清除。
- `$patch` 接受部分字段或基于最新快照返回部分字段的同步函数。Store 复制传入的普通对象和数组，已发布分支只读。`Date` 等特殊对象报告 `operation / store.state`。选中字段变化时整组写入一次，宿主确认成功后同步发布，写入失败保留原内存状态。`$reload` 重读选中字段，保留内存字段。`$reset` 清除持久化快照并恢复全部默认值。同一实例按序提交，跨实例读改写由源协调。
- 共享初始化的发起者超时或退出时，仍有预算的等待者可合并补读一次。App 主源回调超时或提前结束时，在途的原生写入仍可能完成。Store 和设置提交时提供原值。主源 App Cache 等原生操作落定，独立页面和普通 Cache 在写入拒绝后回读，只有当前值仍匹配本次写入时才尝试恢复原值。主源同一实例内，同键读写须等在途写入、回滚与补偿结束。等待受各自回调预算限制，超时后停止派发。其他作用域和纯内存 Store 独立运行。
- `$singleFlight(key, run)` 合并同键在途任务，结束后释放。重置会使此前任务收到的 Store 视图失去提交权。默认传播错误。显式开启 `retryOnOwnerCancel` 后，发起者取消或超时时仍有效的等待者可合并补取一次。站点负责判断能否重做、凭据有效期以及登录切换时的失效范围。
- 主源和独立页面的 `ctx.parallel(items, run, { concurrency })` 按序分批启动任务，默认每批 3 个，按输入顺序返回。并发数必须是正安全整数。操作取消或任务失败时停止后续批次，已启动的工作可能继续。

### HTTP 与会话

- 书源通过 `ctx.http(url, options)` 请求完整地址，默认 GET，支持 HEAD 和 POST。保留 get、head、post 和 getWithSession。
- SDK 生成的 HTML 半屏通过 WebView 的同源 `fetch` 执行普通 HTTP 请求，携带同源 Cookie。请求体和查询参数沿用 SDK 序列化，响应保留原始字节、解码文本、可见响应头与状态检查。请求头受浏览器约束，关闭跳转时遇到重定向按传输失败处理。显式 `transport: 'native'` 会话仍由原生 HTTP 发送认证请求。
- 操作内可用 `ctx.http.create({ baseUrl, query, headers, session })` 绑定 HTTP(S) 前缀和默认值。请求与 `api.url(path, query)` 共用地址规则，前导斜杠保留前缀，完整地址限同源。
- 先追加本次查询，再补缺失的默认参数。请求头忽略大小写，显式 undefined 移除继承项。

#### 会话请求

- 普通客户端和 `ctx.http` 均可按次传入 session，绑定会话的客户端拒绝覆盖。会话请求时，默认使用书源原点，线路书源可显式指定 session.origin。页面、请求目标及实际加载页面必须与所选 HTTPS 原点一致。
- 携带请求头的显式线路游客回退禁止跟随重定向。默认 `transport: 'webview'` 在同源页面内读取指定 localStorage 键，以 Bearer 身份发起 GET 或 POST，仅返回状态码和文本。
- `transport: 'native'` 由同源页面提供访问令牌，站点负责续期。App 按实例、原点与键合并身份读取，在内存中复用至 JWT 到期前 30 秒，其他令牌与游客状态复用 60 秒。主动打开登录页时清空身份，常规登录检查与阅读共享身份初始化。原生请求禁止重定向，认证 GET 遇到 401 重新读取一次，取得不同的令牌才重发。站点仍提供原令牌或重发再次收到 401 时，按游客状态缓存 60 秒。
- 过滤调用方 Authorization。
- 缺少身份时 GET 回退普通请求，启用 retryUnauthorizedAsGuest 时认证 GET 收到 401 也回退一次。POST 缺少身份报 session.required，禁止自动重发。
- Node 仅在离线回放时模拟会话 POST。原生会话 POST 的 Node 和生成 HTML 回放均禁用重定向，场景匹配业务头并排除模拟身份。

#### 请求编码与复用

- 运行时将 `query` 和 POST 的 `body`、`form` 或 `json` 转成最终 URL 和请求体，再交给 transport。查询和默认表单使用 UTF-8，表单可明确选用 GBK，空字符串保留，`undefined` 省略，元组数组按顺序保留重复键。现有查询串及原始 `body` 保持输入字节。三种请求体互斥，JSON 默认使用 `application/json; charset=utf-8`。HTTP 头以大小写不敏感方式合并，显式 `contentType` 优先于头，表单缺省为 `application/x-www-form-urlencoded`。仅 HTTP(S) 合成默认 Origin/Referer。
- `followRedirects` 和 `throwOnHttpError` 分别控制跟随跳转和非 2xx 检查，均默认为 `true`。显式关闭状态检查后可读取 3xx 的状态和 `Location`。完整 HTTP 响应须满足传输字段类型，缺失或无效字段报告 `response`。WebView 会话读取只要求状态与文本。
- 同一安装实例复用内存缓存和请求序号。关闭 CookieJar 时，不同回调按方法、完整 URL、规范化后的请求头与跳转策略共享进行中的普通 GET、HEAD。响应头、诊断、状态检查和截止时间各自独立。请求结束或全部等待者离开后释放复用记录。自原生请求首次发起满 60 秒后，下一次调用重新发起请求，原有等待者继续按各自的截止时间等待。单个回调内的显式重复请求按次执行。带取消信号的请求、POST、网页 XHR 与 WebView 独立执行。原生会话的 HTTP 请求按相同规则复用，身份头参与匹配。
- 页面入口 `requestPage` 和 `fetchPage` 共用普通 HTTP 的 GET、POST 选项，另支持 `debugType`，兼容小写 `get` 和 `post`。默认 GET，提交 `json`、`form` 或 `body` 须显式指定 `method: 'POST'`。`requestPage` 立即返回响应并按指定类别调试原文。首次访问 `page` 时构建 DOM，同一结果只构建一次。`fetchPage` 直接取得页面。作者响应使用 `text` 和 `bodyBase64`，App 传输和版本 1 场景保留其 `data` 和 `body`。`ctx.parseJson` 返回未知值，语法错误关联被解析响应的请求，业务字段由源验证。生成器复用这些入口，未完成实现仍保留 `implementation.todo`。

### 编码与站点解析

- `encodeUtf8` 和 `decodeUtf8` 在书源缺少 TextEncoder 或 TextDecoder 时使用 URI 内建函数处理 UTF-8。App 缺少 TextDecoder 时，GBK 表单通过原生 `utf8ToGbkUrlEncoded` 转换双字节字符并核验字节结构。同步 GBK 非 ASCII 编码仍需支持 GBK 的 TextDecoder。
- `decodeBase64` 校验标准 Base64 格式并返回字节，`decodeBase64Utf8` 另做严格 UTF-8 解码。
- UTF-8/GBK 编码拒绝不可表示字符和非法代理字符，不静默删除；旧编码标签签名保留，其他目标或非 UTF-8 源参数明确拒绝，不承诺全编码支持。网络响应按声明字符集严格解码，已知字符集和原始字节可随响应记录。
- `parsePage` 通过宿主 DOM 解析完整页面或片段，按节点清除 script/style，包括嵌套的 template 内容。`q` 可直接包装元素或解析字符串。`sanitizeHtml` 仅提供有限的字符串清理。站点负责确认隐藏节点、动态正文和独立预期。
- `extractContent` 只提取，`requireContent` 用传入的页面校验源处理后的结果。`readContent` 组合两步，检查入口页与独立正文片段中的标题。容器内的提示与正文共用 `exclude`，容器外的页面提示仍有效。排除选择器在独立容器范围内匹配后代，组合图片回调时用清理后的副本。提取和诊断共用匹配结果。
- `filter.classes` 默认开启，`filter.adText` 优先于 `sanitize`，默认关闭。`indent: 'preserve'` 保留段首全角缩进。`readTextContent` 只要求 `require`，将纯文本换行统一为 CRLF，可将连续换行归为段落。校验失败保留 `content.text`，用 `reason` 区分缺容器、空内容、过滤后空、正文提示和页面提示。
- 正文提取默认在图片后换行，`imageLayout: 'preserve'` 跟随段落和换行标签，`'block'` 使插图独立成段。可用 `baseUrl` 补全地址、`image.attributes` 指定属性优先级、`image.resolve` 筛选或构造可信图片参数。`image: false` 跳过图片。正文文本中的伪造图片标签按文字处理。
- `Q` 保留原有结构契约，SDK 返回的 `PageQuery` 另支持 `ownText`、`matches`、`closest`、`meta`、`clone` 与 `text({ exclude, layout })`。`text()` 去掉首尾空白，段落模式用 LF 分隔，属性 fallback 取首个非空原值。相对地址使用源选定的基准，分页目录省略基准时使用当前请求页。`resolvePagination` 可替换 `{{page}}` 模板，或在绝对 URL 中更新指定查询字段。
- `core/parsing/` 由 collection 统一选择范围，books、chapters、content 分别负责书籍和书单、目录和分页、正文和图片。书名/地址缺失策略由调用者显式选择，页面容器、目录地址及站点特殊逻辑仍由源负责。分页保留页数限制、防循环、地址去重与连续索引。
- `bookList`、`extractChapters` 和 `chapterPages` 用 `container` 检查页面标记，用 `within` 限定到首个匹配范围。两者同时提供时都要命中。书单范围内允许空列表，缺标记或范围报告 `containerField`，缺条目字段按源选择的 skip/error 处理。`createBookDetail` 检查书名、书籍地址和目录地址，回退由源决定。HTML 与 JSON 目录可共用 `createChapter` 的字段缺省值和索引。单页保留 links、named-items 和 container 校验。`map(item, baseUrl, index)` 可返回自定义字段或用 `null` 跳过占位行。
- 分页用 `next` 逐页读取或用 `pages(first)` 按顺序给出相对首页的其余地址。已知页先核对整组循环和预算，再分批加载，按页序合并，保留首个同 ID 条目。目录范围校验失败时，`requestId` 关联对应页的响应。
