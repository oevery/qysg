---
kind: feature
summary: 接通作者可用的 App 服务、回调及输出格式
---

# Change: source-kit-0-2/app-capabilities

## Proposal

把已经封装的浏览器、缓存与 Cookie 能力接到书源上下文，并将契约清楚的可选 App 回调纳入 `0.2`。作者用具名参数与类型化模型，私有格式由适配层转换。

## Spec

### ADDED

- Requirement: 通过 `ctx.browser` 使用具名 `open`、`start`、`load`，拦截调用与作者回调 `shouldAllowNavigation` 联动。缓存和 Cookie 补齐现有桥接的源内删除与写入需求。表单登录的具名读取入口负责 `LoginInfo` 键和 JSON 转换，继续支持已有网页登录及同源会话。Node 缺少对应服务时给出 `unsupported`，离线测试可注入替身。
- Requirement: `getSearchFilter`、`getDiscoveryFilter` 分别映射 `filter`、`findfilter`，透传相应地址或空值。`shouldAllowNavigation` 映射 `shouldOverrideUrlLoading`，布尔值不做字符串化。`decryptImage` 映射 `imagedecrypt`，适配器把字节结果转换为 App 可消费的数值列表。未经实现的可选操作不注册，失败路径以已核实的协议为准。
- Requirement: 基础发现项使用可辨识类型，适配旧 `type`、宽度与仅 WebView 可用的拦截字段。`Book` 增加文档明确的可选 `downloadUrls` 并说明视频类别 `'4'`，沿用既有字段和值域。已知的 HTML 简介和封面、正文图片选项归适配层格式化，避免作者手拼前缀或同一套媒体参数。
- Requirement: 发现控件的 `chars`、缓存和分页，以及图片参数、同行布局和 `dp:` 点击，以能取得的 App 样本或实机行为确认。`Login.select`、`onEvent` 对应的 `callbackjs` 启用字段、购买、朗读和其他未核实协议按现有 App 规则与实际样本决定支持范围。缺少决定性证据的能力保留范围说明，样本与授权已具备的能力可按同一出口接入。参见 [App 规则](../../../docs/reference/app/书源规则说明.md) 与[现有 App 能力边界](../../specs/design.md#app-能力边界)。

### Acceptance

#### Scenario: 原生能力沿正式出口调用并准确报告验证范围

- GIVEN 有相应操作的最小书源、实际生成的 HTML 与原生边界替身，及授权范围内可取得的 App 样本。
- WHEN 执行浏览器访问、表单读取、筛选、拦截和图片解密，并核对 App 专用展示值。
- THEN handler、位置、序列化、布尔值及字节列表符合规则。已验证的实机交互有可追溯证据，其余能力保留明确的未核实状态。

## Design

`installApp` 复用严格 `callNative`、`AppBrowser` 和 Cache/Cookie 封装。同源会话沿用 `sessionGet`。`ctx.cache.getLoginInfo()` 解析 App 的缓存值，表单字段由源校验。App 操作映射负责布尔值、字节列表和发现项转换，独立的展示格式负责简介与图片。图片选项先支持文档中无需转义的单引号字符串。实机布局试点可先用固定正文字符串观察，再核对公共提取结果。发现实机试点优先使用爱丽丝书屋已有的一个榜单维度。

## Tasks

- [x] 接通浏览器、缓存、Cookie 和登录读取，并验证 App、Node 的能力缺失和失败行为。
- [x] 实现契约明确的筛选、拦截、图片解密出口与字段映射。补 `downloadUrls`、视频类别、HTML 简介及可核实的媒体参数转换。
- [x] 用导出规则和实际构建产物核对发现项序列化、图片选项及同行和独立行字符串，更新设计契约与作者说明，记录缺少实机证据的范围。

## Verify

### Required

- [x] 实际生成 HTML 的回归覆盖可选出口注册、原生参数、返回形态、表单登录、失败诊断和缺少拦截回调。`pnpm test --no-cache` 通过 281 项，0 失败、0 跳过。两套类型检查、lint 和 `git diff --check` 通过。
- [x] 公开能力与 [App 导出规则](../../../docs/reference/app/书源规则说明.md)和[设计契约](../../specs/design.md#app-能力边界)核对。专用目录构建通过，检查四个 HTML、四个单源 JSON 和合集。四源 `source verify` 通过 21 个现行场景和生成 HTML 的出口比较。`rsp check` 和 `rsp doctor` 通过。

### Optional

- [ ] 在授权和设备可用时实机验证一个发现控件及分页、同行图、独立图和 `dp:` 点击，记录版本、场景与实际结果。

### Conclusions

- 21 个场景均通过严格请求回放，5 个已有独立正文预期。现行样本文件保持原状。
- 本轮未进行站点在线采样或实机操作。发现控件缓存和分页、图片布局、`dp:` 点击及解密显示需要实机验证。
- `Login.select`、购买、`callbackjs` 启用字段及朗读的作者接口仍待契约证据。图片选项中需要转义的字符暂不支持。

## Blockers

None
