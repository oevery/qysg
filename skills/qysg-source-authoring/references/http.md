# HTTP、编码与会话

在书源操作中用 `ctx.http(url)` 请求完整地址，返回 `text`、`statusCode`、`headers` 和 `bodyBase64` 等字段。默认 GET，可指定 `method: 'HEAD'` 或 `'POST'`。已有 `get/head/post/getWithSession` 方法继续可用。HTML 用 `ctx.fetchPage` 获取 DOM，`ctx.requestPage` 同时返回响应，原文见 `response.text`。页面共用普通 HTTP 的 GET、POST 选项，另支持 `debugType`，兼容小写 `get` 和 `post`。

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
- POST 选择原始字符串 `body`、`json` 或 `form`。表单默认 UTF-8，GBK 用 `formEncoding: 'gbk'`。显式 `contentType` 优先于请求头和自动推断。
- 非 2xx 默认抛出 `SourceError`。检查状态时用 `throwOnHttpError: false`。并发校验时给 `ctx.require` 传入原响应以定位请求。
- 从包根导入 `decodeBase64` 获取字节，`decodeBase64Utf8` 严格解码为文本。非法格式抛出 `EncodingError`。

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

普通客户端和 `ctx.http(url, { session })` 都可按次传入会话。创建时绑定会话后仅支持 GET 和 POST，禁止覆盖身份。WebView 在书源 HTTPS 同源页面内读取 localStorage，使用 Bearer 身份，过滤调用方 Authorization，仅返回状态码与文本。GET 缺少身份时使用普通 HTTP，启用 `retryUnauthorizedAsGuest` 后收到 401 也回退一次。普通请求仍遵循 CookieJar。POST 缺少身份时报 `session.required`，收到 401 不重发。

Node 不继承 App 登录态。录制含时间戳等易变字段的 POST 前，先核对[请求匹配规则](offline-verification.md#请求匹配)中的 `dynamicBody` 选项。
