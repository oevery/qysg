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
- POST 选择原始字符串 `body`、`json` 或 `form`。表单默认 UTF-8，GBK 用 `formEncoding: 'gbk'`，由运行时选择原生或本地编码。缺少 TextDecoder 的书源环境下，直接调用同步 `percentEncodeGBK` 编码中文会抛出 EncodingError。显式 `contentType` 优先于请求头和自动推断。
- 非 2xx 默认抛出 `SourceError`。检查状态时用 `throwOnHttpError: false`。并发校验时给 `ctx.require` 传入原响应以定位请求。
- 从包根导入 `decodeBase64` 获取字节，`decodeBase64Utf8` 严格解码为文本。非法格式抛出 `EncodingError`。

## App 等待与提示

每次 HTTP、会话或后台 WebView 加载最多等待 10 秒，操作总预算 30 秒。用户在前台网页和半屏中的停留时间单独计算。App 动作中每次缓存调用最多等待 3 秒，菜单刷新最多等待 2 秒，均受剩余操作预算限制。超时后原生请求仍可能完成，避免自动重放有副作用的操作。

搜索、发现与阅读遇到错误时用 `ctx.require` 标记稳定字段，或让原始异常上抛。正常空列表直接返回 `[]`。运行时依据最终错误给出提示，已恢复的异常无需提示。只有站点能提供更明确的操作说明时才调用 `ctx.notify`，例如提示实际限流时间。每次操作仅展示第一条提示，避免包含账号、地址、令牌或响应原文。

App 仅在 `env === 'searchone'` 时显示搜索提示。详情、目录和正文的主动提示与公共错误共用 15 秒间隔。后台登录检查、筛选、导航与图片解码回调静默，失败时只记录诊断。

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

普通客户端和 `ctx.http(url, { session })` 都可按次传入会话。创建时绑定会话后仅支持 GET 和 POST，禁止覆盖身份。默认使用书源原点。切线时显式传入已校验的 HTTPS 原点 `session.origin`，页面与目标都必须匹配该原点。WebView 在实际加载的同源页面内读取 localStorage，使用 Bearer 身份，过滤调用方 Authorization，仅返回状态码与文本。GET 缺少身份时使用普通 HTTP，启用 `retryUnauthorizedAsGuest` 后收到 401 也回退一次。普通请求仍遵循 CookieJar。POST 缺少身份时报 `session.required`，收到 401 不重发。

Node 不继承 App 登录态。录制含时间戳等易变字段的 POST 前，先核对[请求匹配规则](offline-verification.md#请求匹配)中的 `dynamicBody` 选项。
