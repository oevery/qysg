# 轻悦时光 2.2.1023 规则兼容性审查

审查日期：2026-10-23。代码基线：`b8e2f27f0ebf85ba604b24a1d98f06a0a5fbbf59`。本轮只收录提取文档和审查结论，不修改实现、类型、模板或测试。

> 历史记录说明：下文“当前”“现实现”“本轮”均指上述审查基线。旧代码链接固定到该提交，原审查结论保持不变；迁移后的现状见[项目导航](../../CONTEXT.md)和[项目设计](../../.rsp/specs/design.md)。

结论：当前四个小说书源使用的基本接口仍与说明兼容，但项目没有覆盖新说明中的完整能力。优先处理特殊协议请求头错误，以及筛选和事件回调的类型、全局注册缺失；随后补齐数据模型、函数参数和桥接方法。不能据此断言网站解析规则仍然可用，也不能把内置说明当作全部原生接口的实现证明。

## 依据与收录位置

规则来自本机轻悦时光 **2.2.1023，build 258** 的「书源规则说明」页。以下四份文件从上轮提取目录逐字节复制，SHA-256 与原文件一致：

- [书源规则说明.md](../reference/qysg-2.2.1023/书源规则说明.md)：添加标题和代码围栏的阅读版本。
- [书源规则说明.txt](../reference/qysg-2.2.1023/书源规则说明.txt)：按界面顺序排列的纯文本。
- [通用JS.html](../reference/qysg-2.2.1023/通用JS.html)：页面中完整的桥接示例，作为参考资料保存，不接入构建。
- [提取记录.json](../reference/qysg-2.2.1023/提取记录.json)：应用版本、二进制摘要、71 个原始文本块、来源和校验信息。

提取记录是上轮的历史快照，其中「未修改当前仓库」描述的是提取当时。本轮已把参考资料加入仓库。原文中的拼写、大小写和示例疑点均保留；原文不直接承担本项目的实现约束。

覆盖范围依据完整辅助功能树，最后一个文本块是事件监听示例；上轮滚动没有产生可见位移，未通过滚动截图另行确认页尾。56 个文本块匹配应用二进制字符串，15 个组合文本块来自界面文本，全部通过长度及 FNV-1a 指纹复核。

## 优先处理的行为问题

### 特殊协议会生成错误的默认请求头

位置：[utils/bridge.ts](https://github.com/oevery/qysg/blob/b8e2f27f0ebf85ba604b24a1d98f06a0a5fbbf59/utils/bridge.ts) 的 `autoFillHeaders()`，第 409 行；`Http.get/head/post()` 共同使用。

说明明确支持 `http2://`、`https2://`。现实现用 `new URL(url).origin` 直接生成 `Origin` 和 `Referer`，这两种协议的 origin 为字符串 `"null"`，因此默认请求会把 `Origin: null`、`Referer: null/` 发送到原生层。这可能影响依赖来源验证的站点。

本轮用实际桥接实现、内存 esbuild 打包和模拟的原生 `callHandler` 记录参数，观察如下：

| 请求地址 | 传给原生层的 Origin | 传给原生层的 Referer |
| --- | --- | --- |
| `https://example.com/book` | `https://example.com` | `https://example.com/` |
| `http2://example.com/book` | `null` | `null/` |
| `https2://example.com/book` | `null` | `null/` |

建议仅为默认请求头计算还原出的 HTTP(S) origin，原始特殊协议 URL 仍传给 App。`http2://` 的具体还原约定需核实后再定；用户显式指定的请求头继续优先。该探针证明的是实际 JS 封装传参，不是原生网络请求结果。当前四个书源没有使用这两种协议。

### 筛选与事件回调没有注册入口

位置：[utils/define.ts](https://github.com/oevery/qysg/blob/b8e2f27f0ebf85ba604b24a1d98f06a0a5fbbf59/utils/define.ts) 第 176 行 `SourceFunctions`、第 302 行 `SOURCE_FUNCTIONS`、第 343 行 `defineSource()`。

说明包含 `filter()`、`findfilter(url)`、`callbackjs(event, book)`，项目的类型和注册列表均没有这三个名字。即使配置对象提供了函数，当前 `defineSource()` 也不会把它们注册到 `window`，因此只补类型不够。

本轮使用实际 `defineSource()` 在隔离 window 中传入这三个回调，结果：

```json
{
  "filter": "undefined",
  "findfilter": "undefined",
  "callbackjs": "undefined"
}
```

建议同时补函数类型和注册列表。`callbackjs` 的 `book` 是书本信息的 **JSON 字符串**；回调返回布尔值。书名、作者、标签、自定义按钮的点击/长按事件可被 `true` 消费；`addBookShelf`、`delBookShelf`、`saveRead` 不受返回值拦截。说明还要求先开启事件监听，但没有给出开关的 JSON 字段，不能据此猜测元数据字段或修改 [templates/json.ejs](https://github.com/oevery/qysg/blob/b8e2f27f0ebf85ba604b24a1d98f06a0a5fbbf59/templates/json.ejs)。

## 类型与函数契约需要补齐

以下定义主要集中在 [utils/define.ts](https://github.com/oevery/qysg/blob/b8e2f27f0ebf85ba604b24a1d98f06a0a5fbbf59/utils/define.ts)。

| 位置 | 文档契约与现状 | 建议更新 |
| --- | --- | --- |
| `SourceFunctions.search`，第 186 行 | 文档为 `search(key, page, env)`；类型只有前两个参数 | 增加 `env`，说明已知的 `searchone` 场景；不要猜测全部 env 枚举。启用筛选时不要再依赖 `getsearch()` 判断类型 |
| `SourceFunctions.chapter`，第 202 行 | 文档为 `chapter(tocUrl, bookurl)`；类型只有 tocUrl | 补书本 URL 参数 |
| `SourceFunctions.content`，第 214 行 | 文档为 `content(url, bookurl, index)`；类型只有 url | 补书本 URL、章节索引参数 |
| `SourceFunctions` | 缺 `filter`、`findfilter`、`callbackjs` | 补类型，并同步注册列表；筛选可返回网址或以 data 开头的 Base64 HTML |
| `Find`，第 132 行 | `type` 仅支持 `0`、`1`；文档另有 `2` 下拉框、`3` 输入框、`4` 按钮 | 补 `action`、`chars`、`default`、`useShouldOverrideUrlLoading` 和新类型；说明控件变化会写入 `cache.set(title, 值)` |
| `Find` 约束 | 文档限定 `js` 用于 type 0、`action` 用于 2/3/4；type > 1 不适用于满行按钮 | 用注释或合适的类型约束表达；保留已有标题项及 `width: 0/1/3` 行为，不臆造 width 2 |
| `Login`，第 161 行 | 文档列有 `select`；联合类型缺失 | 加入 `select`；本说明没有给出它的选项结构，另行核实，不能直接套用 Find 的字段 |
| `Book`，第 73 行 | 缺 `downloadUrls`；type 注释未含 `4` 短剧 | 增加可选下载地址字段，避免让现有小说书源强制填空；补类别说明。现有 type 是 string，因此并未在类型层面拒绝 `'4'` |
| `imagedecrypt`，第 264 行 | 文档要求可被 `Uint8List.fromList()` 接受的整数列表；当前返回 any | 收紧为字节数组契约，例如 `Promise<number[]>`；整数及取值范围仍需运行时保证 |

当前各源仍只声明旧的参数集合，但 JavaScript 可以忽略多余实参，因此不能把参数缺失直接判为现有小说源失效。补公共类型后，可保持不需要上下文的现有实现不变；[scripts/new.ts](../../scripts/new.ts) 的搜索、目录、正文模板则应同步补充参数说明，让新源能够使用这些上下文。

`types/global.d.ts` 导出的全局实例类型来自桥接类。新增桥接类方法会自然出现在全局类型中，不需要再复制一套方法声明。

## 桥接能力覆盖差异

对比 [通用JS.html](../reference/qysg-2.2.1023/通用JS.html) 和 [utils/bridge.ts](https://github.com/oevery/qysg/blob/b8e2f27f0ebf85ba604b24a1d98f06a0a5fbbf59/utils/bridge.ts)，扣除现有的 7 个方法重命名后，`FlutterJSBridge` 缺少 **22 个方法**，`AppCache` 缺少 **4 个方法**。以下是能力缺口，不能仅凭缺失就认为当前四个源已坏。

| 能力 | 文档方法（原名） |
| --- | --- |
| 书源、缓存目录、搜索类别 | `getsourceurl`、`getDirectoryList`、`getsearch` |
| 屏幕尺寸、正文转换 | `getWidth`、`getHeight`、`htmlToText` |
| 视频与朗读 | `showvideoplay`、`voice` |
| 刷新内容、发现页 | `refreshContent`、`refreshExplore` |
| 段评气泡 | `showsvg`、`getsvg`、`addsvg` |
| 动态源代码、登录用户、长提示 | `setHtml`、`getLoginUser`、`showLongToast` |
| WebView AJAX 获取 | `webViewGetAjax` |
| 段评 WebView | `startBrowserDpWithShouldOverrideUrlLoading`、`startBrowserDpwithHtml` |
| 搜索与阅读上下文 | `searchbook`、`getdurChapterIndex`、`getReadBook` |
| 通用缓存与歌词（AppCache） | `allget`、`allset`、`allremove`、`putLyric` |

建议先补与筛选、目录、当前阅读相关的能力，再按使用需要补视频、TTS、段评等接口；新增公开方法可以沿用项目命名风格，但 `callHandler` 名称、参数顺序和序列化必须与原生契约一致。前台 WebView、书源及 TTS 的适用范围需要保留。

原文对部分返回值只给空数组或空字符串兜底，没有完整数据结构，尤其是 SVG 气泡等接口。不能仅从兜底值推断精确返回类型。书本等已给模型的场景可以引用现有模型；细节仍需通过 App 原生行为核实。

`getBuildNumber()` 的注释也应补充原文中的版本判断注意事项：原文说明编译号大于 1000 时去掉第一位，并提示 iOS TestFlight 的显示版本可能不变。原示例本身仍返回原始编译号，不能未经设计就改变项目 getter 的返回值。

## 保留现有封装，不宜直接替换的差异

- `getbuildNumber/getversion/getDeviceid/base64encode/base64decode/openurl/openurlwithMimeType` 对应项目的 `getBuildNumber/getVersion/getDeviceId/base64Encode/base64Decode/openUrl/openUrlWithMimeType`。原生 handler 一致，属于公开 API 命名选择，不是缺少实现。是否提供原名别名取决于是否需要直接运行上游片段。
- 原文 `Http.Get/Head/Post` 与项目的 `http.get/head/post` 参数风格不同，但现有实现正确地在边界序列化 headers。WebView 包装同样主动序列化对象，这些设计不应被原样示例覆盖。
- 原文 HTTP 限速功能默认关闭。项目没有这个可选开关，属于可补能力，不是默认行为不兼容。
- `AppCookie` 的 5 个方法和原生 handler 已覆盖示例。`Chapter` 的字段与文档一致。基础 `info/find/getfinds/pay/getloginurl/shouldOverrideUrlLoading/gethelp` 契约没有发现由本次说明引入的明确不兼容。
- 项目使用自己的 DOM 工具取代 jQuery。现有 `q/sanitizeHtml` 已承担 HTML 解析与去脚本样式工作，无需为了贴近示例重新引入 jQuery。
- 本页是书源说明，不是 TTS 的完整规范。项目已有的 `getttsurl` 不应因本页未列出就被删除或判过时。

## 文档提醒与待核实项

- `bookUrl/tocUrl/chapterId` 不应直接携带 JSON 字符串；原文指出 iOS 18 以下会传递失败，可使用 Base64。当前四源使用普通地址，未发现这类传参；返回书本或目录整体的 `JSON.stringify()` 是文档要求，与此限制不同。
- 正文只支持 img 标签、简介需要 `@html:` 的基础行为已在类型注释中体现。后续可补图片 `js/headers/imageDecode`、`dp:数量`、Base64 SVG 不支持百分比等开发说明，不必因此重写当前文本源。
- [utils/helpers.ts](https://github.com/oevery/qysg/blob/b8e2f27f0ebf85ba604b24a1d98f06a0a5fbbf59/utils/helpers.ts) 的 `extractContent()` 会在每个图片后插入换行。若以后开发依赖同行图片的段评源，需要专门核对图片布局；当前纯文字 fixture 不能证明段评显示正确，本轮不把它认定为已验证的 UI 缺陷。
- 说明中 `Login` 后面还附有发现 type 0/1 的文字；目录说明用了 `isvip/ispay`，对象字段则是 `isVip/isPay`。这些疑似编辑问题均保留在原文中，不应据此改坏现有字段。
- 事件开关、select 选项结构、若干桥接方法的返回结构，以及新控件的 App 实际行为，仍需后续原生/界面验证。

## 验证与建议顺序

本轮验证：

1. 四份参考文件复制前后 SHA-256 一致；71 个原始文本块及对应文件摘要保留在提取记录中。
2. 实际桥接实现的参数探针复现了特殊协议的 null 请求头；实际工厂函数探针复现了三个新回调未注册。探针只在内存运行，未请求书源网站，未修改源码或构建产物。
3. 使用已安装的 `./node_modules/.bin/vitest run`：**4 个测试文件、20 个测试全部通过**。这些是现有网站 HTML fixture 解析测试，不能证明桥接契约、新功能或 App 真实调用可用。

建议实施顺序：先修特殊协议默认头，再补三个入口的类型与注册、上下文参数和数据模型，随后分批补桥接能力，并同步生成器和开发说明。验证应使用真实的 `Http/FlutterJSBridge/defineSource`，只替代原生 `callHandler` 或浏览器边界；避免用全量桥接 mock 得出桥接实现正确的结论。App 真实筛选、事件监听及新控件的验收单独进行。
