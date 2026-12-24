# HTTP、编码与会话

在书源操作中用 `ctx.http(url)` 请求完整地址，返回 `text`、`statusCode`、`headers` 和 `bodyBase64` 等字段。默认 GET，可指定 `method: 'HEAD'` 或 `'POST'`。已有 `get/head/post/getWithSession` 方法继续可用。HTML 用 `ctx.fetchPage` 获取 DOM。先检查原文时用 `ctx.requestPage`，读取 `response.text` 后按需访问 `page`。页面共用普通 HTTP 的 GET、POST 选项，另支持 `debugType`，兼容小写 `get` 和 `post`。

```ts
const page = await ctx.fetchPage(url, {
  method: 'POST',
  form: { keyword },
  debugType: 'list'
})
```

## 复用 API 配置

```ts
const api = ctx.http.create({
  baseUrl: 'https://example.org/api/v1',
  query: { lang: 'zh' },
  headers: { Accept: 'application/json' },
})
const response = await api('/search', {
  method: 'POST',
  json: { keyword, page }
})
const items = ctx.parseJson(response, 'search.list')
ctx.require(Array.isArray(items), 'search.list', 'parse', response)

const next = api.url('/books', { page: '{{page}}' })
```

- `baseUrl` 是不带查询、片段和凭据的 HTTP(S) 前缀。`books` 和 `/books` 都保留前缀。完整地址必须同源。`api.url` 仅生成地址，分页可用 `resolvePagination(next, page)`。
- 保留原查询串，先追加本次参数，再追加缺失的默认参数。重复键用元组数组。请求头忽略大小写。传 `undefined` 可移除继承项，空字符串保留。
- POST 选择原始字符串 `body`、`json` 或 `form`。表单默认 UTF-8，GBK 用 `formEncoding: 'gbk'`，由运行时选择原生或本地编码。缺少 TextDecoder 的书源环境下，直接调用同步 `percentEncodeGBK` 编码中文会抛出 EncodingError。显式 `contentType` 优先于请求头和自动推断。
- 非 2xx 默认抛出 `SourceError`。检查状态时用 `throwOnHttpError: false`。并发校验时给 `ctx.require` 传入原响应以定位请求。
- 从包根导入 `decodeBase64` 获取字节，`decodeBase64Utf8` 严格解码为文本。非法格式抛出 `EncodingError`。

## App 等待与提示

App 每次回调有 60 秒总预算，HTTP、会话和后台 WebView 等待原生返回。前台网页和半屏交互暂停计时。设置动作单次缓存调用最多等待 3 秒，菜单刷新最多 2 秒，均受剩余预算限制。超时后原生请求仍可能完成，避免自动重放有副作用的操作。

同一 App 实例关闭 CookieJar 时，不同回调可以复用方法、地址、请求头和跳转策略相同的进行中 GET 或 HEAD。单次回调中显式发起的重复请求仍按次执行。带取消信号的请求、POST、网页 XHR 和 WebView 独立执行。原生会话的 HTTP 请求按相同规则复用，身份头参与匹配。请求完成、所有等待者退出或自首次发起满 60 秒后，再次调用会重新访问原生。后续等待者不会延长复用期。

搜索、发现与阅读遇到错误时用 `ctx.require` 标记稳定字段，或让异常上抛。普通加载失败交给 App 界面展示，正常空列表直接返回 `[]`。运行时会提示最终 401、必需会话缺失和 429。站点明确返回阅读权限限制、限流等待时间或配置错误时才调用 `ctx.notify`。暂未找到正文时保留诊断，避免推断登录或权限状态。

每次操作只显示第一条提示，除用户动作外，15 秒内相同提示只显示一次。搜索仅 `env === 'searchone'` 可提示。后台登录检查、筛选、导航与图片解码回调静默。提示中避免包含账号、地址、令牌或响应原文。

## 登录态

Cookie 站点用普通 HTTP，App 的 `cookieJar` 默认开启。登录 WebView 与原生 HTTP 是否共享 Cookie 需实机核对。手动管理用 `ctx.cookie`，App 弹窗输入用 `ctx.cache.getLoginInfo()`。登录是否有效由 `operations.login` 检查站点实际响应。

```ts
const session = { page: '/', tokenKey: 'access_token' }
const profile = await api('/me', { session })
const user = ctx.http.create({ baseUrl: 'https://example.org/api', session })
const shelf = await user('/shelf', {
  method: 'POST',
  json: { page: 1 }
})
```

普通客户端和 `ctx.http(url, { session })` 都可按次传入会话。创建时绑定会话后仅支持 GET 和 POST，禁止覆盖身份。默认使用书源原点。切线时显式传入已校验的 HTTPS 原点 `session.origin`，页面与目标都必须匹配该原点。默认由 WebView 在实际加载的同源页面内读取 localStorage，使用 Bearer 身份，过滤调用方 Authorization，仅返回状态码与文本。GET 缺少身份时使用普通 HTTP，启用 `retryUnauthorizedAsGuest` 后收到 401 也回退一次。普通请求仍遵循 CookieJar。POST 缺少身份时报 `session.required`，收到 401 不重发。

需要复用同源访问令牌时，设置 `session.transport: 'native'` 并将 `page` 指向站点能恢复登录的页面。App 按实例、原点和键合并身份读取，主动打开登录页时清空缓存，登录检查复用已有身份。HTTP 禁止跳转，认证 GET 遇到 401 重新读取一次，仅在令牌变化时重发。原令牌未变化或新令牌仍被拒绝时，短期按游客处理。刷新凭据由站点管理。

站点 WebView 自行续期时沿用会话读取。由书源负责更新的短期票据、跨实例状态与并发刷新见[状态与并发](state.md)。

Node 不继承 App 登录态。录制含时间戳等易变字段的 POST 前，先核对[请求匹配规则](offline-verification.md#请求匹配)中的 `dynamicBody` 选项。
