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

- 内部执行区分原生拒绝、无效响应、非 2xx HTTP、解析/编码、分页/预算、请求不匹配、超时、取消、不支持能力和文件错误，保留源、操作、请求关联与可用根因。源检查页面特征及必需字段，正常空搜索仍返回数组。App 失败时保留空数组 JSON、空对象 JSON、空正文或登录 false 等兜底，通过 log 报告不含 URL、请求头、正文或异常消息的安全诊断。
- App 每次回调独立等待最多 60 秒，HTTP、会话和后台 WebView 共用回调剩余时间。前台浏览器与半屏交互暂停计时。超时只结束本地等待，迟到结果不能重新交付、触发后续请求或弹出提示。设置动作单次缓存等待上限为 3 秒，刷新发现菜单上限为 2 秒，两者最多使用剩余预算的一半，为回滚和提示留出时间。
- App 用原生界面展示普通加载失败，保留安全诊断。最终 401、缺少必需会话、429、设置和交互操作失败可提示。阅读权限等站点业务状态由源确认后调用 `ctx.notify`。每次操作至多一条，主动提示优先。除用户动作外，同一实例 15 秒内相同文案只显示一次。搜索仅 `env === 'searchone'` 可提示，登录检查、图片、过滤和导航回调静默。

### HTTP 与会话

- 书源通过 `ctx.http(url, options)` 请求完整地址，默认 GET，支持 HEAD 和 POST。保留 get、head、post 和 getWithSession。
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
- 页面入口 `requestPage` 和 `fetchPage` 共用普通 HTTP 的 GET、POST 选项，另支持 `debugType`，兼容小写 `get` 和 `post`。默认 GET，提交 `json`、`form` 或 `body` 须显式指定 `method: 'POST'`。`requestPage` 同时提供响应。作者响应使用 `text` 和 `bodyBase64`，App 传输和版本 1 场景保留其 `data` 和 `body`。`ctx.parseJson` 返回未知值，语法错误关联被解析响应的请求，业务字段由源验证。生成器复用这些入口，未完成实现仍保留 `implementation.todo`。

### 编码与站点解析

- `encodeUtf8` 和 `decodeUtf8` 在书源缺少 TextEncoder 或 TextDecoder 时使用 URI 内建函数处理 UTF-8。App 缺少 TextDecoder 时，GBK 表单通过原生 `utf8ToGbkUrlEncoded` 转换双字节字符并核验字节结构。同步 GBK 非 ASCII 编码仍需支持 GBK 的 TextDecoder。
- `decodeBase64` 校验标准 Base64 格式并返回字节，`decodeBase64Utf8` 另做严格 UTF-8 解码。
- UTF-8/GBK 编码拒绝不可表示字符和非法代理字符，不静默删除；旧编码标签签名保留，其他目标或非 UTF-8 源参数明确拒绝，不承诺全编码支持。网络响应按声明字符集严格解码，已知字符集和原始字节可随响应记录。
- `parsePage` 清理 script/style 后使用宿主 DOM，不提供通用安全净化或沙箱。正文按容器与启发式过滤，隐藏节点、动态正文识别与独立预期仍由源负责。正文提取默认在图片后换行，`imageLayout: 'preserve'` 跟随段落和换行标签，`'block'` 使插图独立成段。可用 `baseUrl` 补全地址、`image.attributes` 指定属性优先级、`image.resolve` 筛选或构造可信图片参数。`image: false` 跳过图片。正文文本中的伪造图片标签按文字处理。
- Q 文本读取去掉前后空白，属性 fallback 取首个非空原值。相对地址使用源选定的基准，分页目录省略基准时使用当前请求页。`resolvePagination` 可替换 `{{page}}` 模板，或在绝对 URL 中更新指定查询字段。
- `core/parsing/` 按 books、chapters、content 归属可选书籍字段、书单映射、目录提取与分页、正文提取与副本清理；不另设宽泛 composition/parsing 文件，不引入规则解释器或猜测站点结构。书名/地址缺失策略由调用者显式选择，页面容器、目录地址及站点特殊逻辑仍由源负责。分页保留页数限制、防循环、地址去重与连续索引。
- `bookList` 用 `container` 检查页面标记，用可选的 `within` 限定条目查找范围。范围为空列表合法，缺标记或范围报告 `containerField`，缺条目字段按源选择的 skip/error 处理。`createBookDetail` 检查书名、书籍地址和目录地址，回退由源决定。HTML 与 JSON 目录可共用 `createChapter` 的字段缺省值和索引。单页与分页目录保留各自校验、去重、循环及预算规则。
