# Project Design: qysg

## Purpose

`@oevery/qysg-source-kit` 供独立 TypeScript 项目定义、测试和构建轻悦时光书源。App WebView 加载生成的 HTML，通过 JSON 索引导入。`sources/` 是通过包入口开发和验证的示例项目。

## Boundaries

- 仓库负责书源解析、共享 DOM/编码工具、JS 到原生桥接封装、静态产物构建和离线测试。
- App 负责原生 handler、网络执行、WebView、登录交互及阅读界面；站点负责在线内容与页面结构。仓库的 mock 或 fixture 不证明这些外部系统当前可用。
- 构建结果位于 `dist/`；本地构建只写产物。核心包构建先清理专属 `source-kit/dist/`，由版本标签发布到 npm，示例站点由 `main` 的 CI 在检查通过后构建并部署，触发条件见[交付指南](../../docs/guides/release.md#触发条件)。
- 仓库采用 [App 直接导出的书源规则说明](../../docs/reference/app/书源规则说明.md)，旧版通过 Git 追溯。项目支持范围见下节。

### App 能力边界

源能力由 [SourceMethods / SourceOperations](../../source-kit/src/types/source.ts) 定义。[App 安装器](../../source-kit/src/app/install.ts) 通过 [APP_OPERATIONS](../../source-kit/src/app/protocol.ts) 映射作者操作与 App 回调。可用原生行为以实际 App 证据为准。

| 范围 | 当前边界 |
| --- | --- |
| 作者操作 | `search`、`getBook`、`getChapters`、`getContent`、`getDiscoveryEntries`、`browse`、`getHelp`、`getLogin`、`login` 及下列可选回调。App 保留默认帮助，并提供返回 false 的默认 `callbackjs`，交由原生处理事件 |
| 搜索分类 | 未声明 `getSearchFilter` 的 `searchone` 搜索中，`ctx.getSearchType()` 按需调用无参 `getsearch`。其他环境、未知值或桥接失败返回 `'all'` |
| 筛选 | `getSearchFilter` → `filter`，`getDiscoveryFilter({ url })` → `findfilter(url)`。返回 URL、Base64 HTML 的 data URL 或空串 |
| 原生回调 | `shouldAllowNavigation({ url })` → `shouldOverrideUrlLoading`，返回原生布尔值，失败返回 `false`。`decryptImage({ url, imageBase64 })` → `imagedecrypt`，将 `Uint8Array` 转为数值数组，失败返回空数组 |
| 数据模型 | `Find.kind` 支持 `group`、`list`、`script`、`webview`、`select`、`input`、`button`。标题行使用空 URL，列表与脚本为 type 0，网页为 1，设置与按钮为 2–4。`LoginField` 支持 `button`、`text`、`password`。`Book` 支持 `downloadUrls`，`type` 为字符串，文档包含视频 `'4'` |
| 屏宽 | `ctx.screenWidth()` 调用无参 `getWidth`，原生不可用时返回 `undefined`，章末 SVG 使用默认宽度 |
| 半屏 | `ctx.browser.sheet({ url, title, html? })` 调用 `startBrowserDp(url, title)` 或 `startBrowserDpwithHtml(url, html, title)`。页面脚本独立运行 |
| 浏览器 | `ctx.browser.open` 调用 `openurl`，`start` 调用前台浏览器，`startHtml({ title, html })` 校验原生 `base64encode` 的返回格式后构造 data 页面并复用 `start` 回传，`load` 调用 `webview`，可选地址或源码捕获。`start({ intercept: true })` 和发现网页的 `intercept: true` 均要求 `shouldAllowNavigation` |
| 存储 | `ctx.cache` 提供源内字符串存储的读取、写入和删除。`getLoginInfo()` 隐藏 `LoginInfo` 键，将空值转为 `null`，将 JSON 返回为未知值。`ctx.cookie` 支持按 URL 读、写、删除及按名称读写单个 Cookie |

`Login.select`、`callbackjs` 启用字段、购买和 TTS 保留待核实。全局缓存和阅读上下文尚无作者入口。P3b 实机已验证 `dp:` 气泡、Base64 与 URL SVG 的点击及两种半屏调用。封面选项、图片解密和其他客户端版本仍需实机核对。

## Contracts

| 查什么 | 契约 |
| --- | --- |
| 源定义、App 注册与失败、请求预算、会话和内容解析 | [书源运行时](runtime.md) |
| 发现与设置、页面隔离、查询恢复、列表交互与主题 | [展示与页面](ui.md) |
| Node 回放、样本、CLI、验证及产物 | [开发工具与构建](tooling.md) |

## Structure

- 单包由 tsdown 按模块输出，根入口导出作者 API、原生展示与纯类型，`/ui` 提供可选 Preact 组件，`/vite` 导出插件与预览源发现能力，`/testing` 导出离线测试工具。`core/` 共享运行时独立于站点、UI、App 和 Node。`presentation/` 负责原生展示与设置提交，`ui/index.ts` 汇总组件和页面，`/cli` 提供命令入口。App 层负责注册、桥接与序列化，Node 层负责 CLI、回放及构建，两者使用同一份操作定义。Valibot 仅由 Node 的配置、构建元数据和具名入参校验使用，App 入口与书源运行时无需加载它。
- `qysg` 从消费项目读取书源入口和 `qysg.config.ts`，模板随库分发。部署地址、默认元数据、帮助主页、UA 和时区由消费项目配置。仓内示例使用相同布局，其站点行为与回归见[示例说明](../../sources/README.md)。

## Constraints

- 使用 Node.js 24、包清单固定的 pnpm 与现有锁文件。App WebView 产物不引入 Node 专属能力，默认不依赖远程 jQuery；新增外部脚本需要具体消费场景。
- 离线验证只覆盖所选样本及本地 App 契约。站点当前行为和 App 实机结果分别验收；构建与类型检查各自执行。
