# 书源编写教程

本页面向新增或修复书源的维护者，按“准备样本 → 生成骨架 → 实现解析 → 回放与测试 → 构建”完成本地开发。已有书源可直接从[离线执行与排错](#离线执行与排错)开始。

## 前置要求

- 在仓库根目录使用 Node.js 24、pnpm 11.4.0，并安装 `package.json` 和锁文件声明的依赖。
- 准备目标页面或已有场景；仅有网址时，按任务授权用浏览器或已有工具采样。CLI 不内置浏览器、自动登录或过盾，采样工具不是离线开发的前置。
- 本地检查与真实站点、App 实机验收分开；联网、发布和部署不由开发或构建成功自动授权。

需要采样响应时转到 [Playwright MCP 采样](docs/guides/sampling.md)；需要正式证据验收时转到[样本证据与正式回归](docs/guides/fixtures.md)。

## 编写书源

### 保存页面到本地

> 录制会访问真实网站，需按任务授权执行。已有页面可以先离线导入，不要求解析器完成。原始样本不覆盖，未知采集信息不补造。

`pnpm source import /绝对路径/page.html --outdir /专用候选目录` 只复制已有页面，生成候选 sample.json；源、请求、状态、字符集和时间未知时保持 null。仅 HTML 的导入不能直接作为完整请求回放。

已知信息可加 --source-id、--url、--status、--charset、--captured-at；这些字段只记录提供的信息，不从 HTML 推断采集状态。sample.json 仍没有完整请求证据，不能直接改名为 scenario.json。当解析器尚未完成时，可以先运行实际操作并显式录制，保留已收到的响应作为失败候选；请求失配或网络失败前没有响应时可能没有候选文件。

解析器完成后，`pnpm record <id>` 从 testSeeds 取得操作输入，沿实际操作链取得所有响应，在 `tests/fixtures/<id>/recordings/` 新建 recording 或 candidate 目录。成功场景与失败候选均有 scenario.json 和独立响应文件；请求身份使用方法与完整 URL/body/头的匹配摘要，默认报告不打印这些值，凭据响应头不保存。旧 HTML 保留，生成目录默认忽略，不自动成为测试预期。失败候选可以供修正解析，但不能据此自动生成正确答案。

操作录制的响应文本文件统一以 UTF-8 保存，传输解码使用的 charset 和字节 body 独立记录；完整场景加载时严格检查 UTF-8。初始文件导入则保留原始字节，不猜测未知编码。

### 生成书源

在仓库根目录可以先预览，再写入：

```sh
pnpm --silent source new demo --name '示例书源' --url https://example.com --method GET --no-find --no-login --preview
pnpm --silent source new demo --name '示例书源' --url https://example.com --method GET --no-find --no-login
```

预览返回 JSON 的 content 字段，不创建文件或目录。写入默认生成 src/sources/demo.ts；--outdir 选择其他目录，已有文件及大小写冲突均拒绝覆盖。方法支持 GET/POST，发现默认开启、登录默认关闭，分别用 --find/--no-find 和 --login/--no-login 控制。名称的引号和反斜杠按原字符串保留。生成文件依赖本项目的 #src/* 映射，不是独立工程。

`pnpm new <id>` 保留交互方式，带完整命令选项时也可非交互运行。四源和生成器统一使用 operations：源返回对象、数组或正文，App 安装器负责协议序列化。骨架请求页面后报告 implementation.todo，完成解析后才移除该检查，不能把默认空结果当作已完成。接口例子见 [fqsk](src/sources/fqsk.ts) 与 [项目设计](.rsp/specs/design.md)。

跨目录导入使用唯一的 `#src/*` 映射。书源从 `#src/source-kit/index` 选择作者能力，从 `#src/types/index` 通过 `import type` 获取共享纯类型；同模块文件使用相对导入。无需添加 `@` 别名或逐目录的 `index.ts`，source-kit 内部不回引作者入口。

### 填写测试相关变量

填写 testSeeds 的操作输入：search 的 key/page，以及 info/chapter/content 的 URL、find 的分类 URL。录制器调用实际源操作构造请求，不再消费另一份 URL/body 模板。

### 完成书源

根据保存的页面实现 `src/sources/<id>.ts` 的 operations，再移除对应 `implementation.todo`。通过 `ctx` 请求和解析页面，用 `ctx.require` 检查页面特征与必需字段；返回内部模型或正文字符串，不自行做 App 协议的 JSON 序列化。上下文接口见 [types/runtime.ts](src/types/runtime.ts)，稳定约束见[源定义与 App 出口](.rsp/specs/design.md#源定义与-app-出口)。

#### 复用解析组合

优先使用 [source-kit 作者入口](src/source-kit/index.ts) 中的组合能力；实现按 [books](src/source-kit/parsing/books.ts)、[chapters](src/source-kit/parsing/chapters.ts)、[content](src/source-kit/parsing/content.ts) 归属，站点只保留字段选择、转换和特殊请求：

- `createBook(fields)`：显式提供 `name`、`bookUrl`，可选展示字段使用统一默认值。它不校验页面，也不猜测目录地址；`tocUrl` 及必填检查仍由源负责。
- `bookList(ctx, document, fields, { container, items, containerField, invalid, itemField })`：先按 `container` 检查页面特征，失败使用 `containerField`；再按 `items` 选取并映射书单。`invalid: 'error'` 必须提供 `itemField`，用于拒绝缺书名或地址的条目；`'skip'` 明确忽略它们，无须提供条目诊断字段。容器存在而条目为空仍是合法空列表。
- `extractChapters(ctx, document, { baseUrl, container, items, validation })`：单页目录共享检查与提取。`links` 要求原始链接非空，但允许无效条目被忽略后为空；`named-items` 逐条拒绝缺名，并要求有效结果非空；`container` 仅检查容器，供分页复用。三种策略保留各源既有的 `chapter.list/name/items` 错误边界，不自动改判站点数据。
- `chapterPages(ctx, url, { baseUrl, container, items, next })`：复用同一目录提取流程，允许容器存在的空中间页；负责页数上限、防循环、按章节地址去重、连续索引及最终非空检查。源仍提供下一页识别，不自动排序或猜测地址。
- `readContent(ctx, document, container, { exclude, sanitize })`：`container` 可为页面内选择器或已经解码的 Q 片段；在副本中排除指定节点，复用正文提取与失败提示检查。额外广告文本过滤须显式开启；动态正文的 token、后续请求、站点标记去除与回退仍留在源内。
- `findGroup(title, entries)`：用 `[名称, URL]` 条目生成分组标题和 type 0 发现项，不改变 URL。

四源和生成器不使用 `$` 前缀：整页命名为 `document`，局部节点按 `container`、`item`、`row`、`titleLink`、`chapterLinks`、`contentNode` 等职责命名；页码为 `pageNumber`。`Q.text()` 已 trim，无需重复 `.trim()` 或 `|| ''`；去除站点前缀后确需再次 trim 的地方仍保留。`exists()` 读取节点存在性，`attr('src', 'data-src')` 按顺序取第一个非空属性且不修改其文本；`url(baseUrl, 'src', 'data-src')` 按调用者显式基准解析地址，缺省属性为 href，不从页面猜测基准。

`ctx.requestPage(url, { method, headers, body, debugType })` 同时返回 `{ response, page }`，可用 `{ response, page: document }` 解构。POST 搜索无需再手动串联请求和解析；脚本数据从 `response.data` 提取，页面仍剔除 script/style，不执行站点脚本。简单 GET 可继续使用 `ctx.fetchPage`。两种入口都经过同一 runtime 请求检查。严格 Base64/UTF-8 解码使用 `decodeBase64Utf8`；站点脚本变量识别仍由源负责。

调试类别使用 `list`、`info`、`chapter`、`content`，例如 `ctx.fetchPage(url, 'list')`；`list` 表示列表，可由搜索或发现显式选择。省略类别时不输出，不按当前操作名自动推断；App 安装边界才映射回原生 0/1/2/3，`FlutterJSBridge.text` 保留数值兼容入口。四源原来不输出发现页调试的位置仍不输出。

生成器提供这些组合的多行示例选择器，而不是可直接使用的站点规则；详情示例即使移除未完成检查，仍校验书名与目录地址。只有确认详情页可兼作目录页时才保留 `bookUrl` 回退，否则须调整目录选择器与回退规则；非空地址并不证明它确实是目录。发现示例完整映射书单，登录骨架仍保留 `implementation.todo`，不能靠 Cookie 长度推断新站点已经登录。

#### 平台 SDK 与兼容入口

书源通过 `ctx` 使用服务，不直接导入 App SDK。需要维护 App 适配层时，使用 [app/native.ts](src/app/native.ts) 的 `AppBrowser`：`open(url, { mimeType })`、`start({ url, title, headers, intercept })`、`load({ url, script, html, body, headers, capture })`；`capture` 明确选择 URL 或源码匹配，内部处理原生位置参数、空值占位和 JSON 序列化。`intercept: true` 仍要求调用环境实现上游拦截回调，不能视为项目已支持该源操作。

新浏览器入口失败抛出 `BridgeError`；`code` 区分平台未就绪/不可用与原生拒绝，`diagnostic()` 仅暴露 code/handler，原始异常只保留在 cause 中，不应直接输出。它不自动等待就绪，也不保证原生返回结构经过运行时校验。

原 `FlutterJSBridge` 方法保留历史兜底，内部复用新入口。`AppCache`、`AppCookie` 默认保持旧空值约定，可通过 `{ failure: 'throw' }` 使用严格失败语义；正式安装器已选择严格模式，因此缓存/Cookie 调用失败不再被误当作正常空结果。正常返回 `null` 仍是正常返回。runtime 为服务失败提供操作上下文，App 全局出口继续既有兼容兜底，不新增原生错误协议。

书源通过 `ctx.cache.get(key)` 和 `ctx.cache.set(key, value)` 读写 App 字符串存储。持久化键应带源标识，失效时间由书源根据数据更新频率决定。`ctx.cache.memory` 用于在同一运行时的操作之间复用临时字符串，书源负责限制数量；新实例从空表开始。Node 默认回放不注入原生缓存。

书源测试放在 `tests/sources/<id>.test.ts`，以独立确认的书名、链接、章节或正文作为预期。运行 `pnpm exec vitest run tests/sources/<id>.test.ts`；跨源改动运行 `pnpm test`，改动的 TS/JS 文件运行 `pnpm exec eslint <paths>`。

`pnpm typecheck:runtime` 严格检查核心、App 适配与全部四源，`pnpm typecheck:tools` 检查 Node 工具与相关测试，后者沿用基础非 strict 设置。当前两个命令不代表所有运行时测试均完成类型检查；打包成功也不等于类型正确。

## 离线执行与排错

仓库提供四源的 info.scenario.json，使用历史 HTML 和显式合成 HTTP 元数据。例如：

```sh
pnpm --silent source run fqsk info '["https://aabook.xyz/book-6580.html"]' --scenario tests/fixtures/fqsk/info.scenario.json
```

默认 stdout 为版本化 JSON 摘要，`--details` 才输出解析结果。回放检查源/操作输入、方法、已编码 URL/body/头和请求次序，多余请求、未消费响应或缺样本均失败，不回退到网络。回放成功表示该场景的请求及解析通过，独立关键结果仍需测试断言；不证明站点现时可用。

`source replay` 是要求 --scenario 的离线入口；`source record <id> <operation> '<JSON数组>' --outdir <目录>` 调用同一录制服务，仍需 --network 或已有 --scenario。run 的 --record 写法继续可用。输入模式冲突或命令不支持的选项会失败，不能以 --network 覆盖一个回放场景。

排错时先看 diagnostic 的 code、field、requestId，再定位场景中的对应响应。--details 另提供 requests[].match：实际请求方法、查询值脱敏的地址及覆盖完整请求的指纹；不打印原始请求头或 body。编码错误可从错误路径、查询键和与冻结场景的指纹差异定位，解析错误可读取候选目录下 response-N.html。敏感页面和正文只在本地按需读取，不复制到共享报告。

确需联网时显式加 `--network`；记录单个操作时再加 `--record --outdir /专用记录目录`。默认单请求等待 10000ms、操作截止 30000ms、目录页数上限 100，分别用 `--request-ms`、`--operation-ms`、`--max-pages` 调整；实际预算写入报告。默认页数覆盖现有离线样本，不承诺每本在线长目录均能在默认预算内完成。

失败诊断区分 HTTP/解析/编码、请求不匹配、分页循环、预算、超时、取消及未支持能力，并带请求序号或字段路径。SIGINT 形成非成功取消；超时/取消后忽略迟到响应，不提交成功记录。本地无法模拟 App WebView 登录、过盾和特殊协议时报告 unsupported，不静默使用普通 fetch。

## 验证与 AI 使用顺序

```sh
pnpm --silent source help
pnpm --silent source verify fqsk
pnpm --silent source verify fqsk --scenario tests/fixtures/fqsk/info.scenario.json
```

verify 汇总两套现有类型检查、tests/sources/<id>.test.ts、所选场景回放、完整候选构建及 App 出口对照。默认场景为 tests/fixtures/<id>/ 顶层的 *.scenario.json；可重复 --scenario 指定多个文件，不自动消费 recordings 中的失败候选。App 检查执行实际 HTML，通过原生边界替身核对初始化、帮助、选定操作的请求和序列化。构建写独立临时目录后清理，默认 dist 不变；类型检查和构建覆盖全仓，其他源错误也可能阻止本次验证。

源测试负责独立确认的书名、链接、章节或正文预期；回放只消费给定请求和响应，不自动把解析输出当正确答案。已关联的正文 .expected.json 另由 verify 在 Node 与正式 HTML 核对。各源当前正式场景和独立断言见[默认回归范围](docs/guides/fixtures.md#正式真实-fixture-与默认回归)，默认 verify 还会发现顶层历史场景；这仍不代表所有操作都已在线复测或 App 实机验收。

全部适用检查通过才返回 passed/退出 0；缺源测试、缺回放场景或有跳过时为 incomplete/退出 1，编译、测试工具报错（包括空测试文件）或其他检查失败为 failed/退出 1。SIGINT 为取消/退出 130。每个外部检查工具等待上限为 30 秒；源回放和 App 异步检查复用请求/操作预算，--operation-ms 不是整条 verify 的总耗时。完整构建和同步代码不承诺强制抢占。工具失败可按 checks[].command 单独运行查看编译或测试详情。

维护者与命令型 AI 使用同一顺序：

1. 外部保存页面后 import，保留真实、合成和未知信息；没有源或解析器也可开始。
2. new --preview 检查骨架，再写入。参照 types/models.ts、types/source.ts 的内部模型与操作契约和现有源实现 operations。
3. 根据独立请求证据建立场景，使用 run/replay；需要保留响应时加 --record --outdir。不能为了跑通而捏造请求或响应。
4. 通过诊断与候选响应定位 TODO、编码或字段错误，修正后用同一冻结场景再次运行。
5. 为关键结果补独立测试，再 verify；failed 或 incomplete 都不能当作完成。发布仍是另行授权的动作。

工具复用现有浏览器、命令和文件；可选的 Playwright MCP 只负责 Agent 采样，离线开发与验收不依赖 MCP 或模型 SDK。当前隔离任务验证了流程可用，没有测量 AI 轮次或耗时收益。源和测试代码仍须遵守离线约定，这些命令不构成任意代码沙箱。

## 产物生成

`qysg.config.ts` 文件为项目所需部分配置存放位置，可以按需修改。

自行托管时，将 `qysg.config.ts` 中的 `BASE_URL` 改为实际托管地址；JSON 会引用该地址下的 HTML。构建不发布文件，也不保证该地址已经提供本次生成的 HTML。

运行 `pnpm build` 命令生成最终的产物，`dist/html` 文件夹中为书源 html，`dist/json` 文件夹为生成的 json 文件。

## 专题与接口入口

细节按任务读取，不是开发主线的额外前置。

### Playwright MCP 采样

取得真实响应、页面观察或处理人工登录交接时，见[采样指南](docs/guides/sampling.md)。

### Agent 材料清单与 fixture 冻结

整理 sample.json、补齐部分材料、预览/冻结和核对严格证据时，见[材料与冻结流程](docs/guides/fixtures.md#agent-材料清单与-fixture-冻结)。

### 正式真实 fixture 与默认回归

查看四源正式场景、独立断言和证据边界时，见[默认回归范围](docs/guides/fixtures.md#正式真实-fixture-与默认回归)。

## 部分函数介绍

接口签名、参数和返回值随源码类型与 TSDoc 维护：共享纯契约见 [types/index.ts](src/types/index.ts)，作者能力见 [source-kit/index.ts](src/source-kit/index.ts)，具体职责由[项目导航](CONTEXT.md)定位。App 函数协议见 [app/protocol.ts](src/app/protocol.ts)，原生封装见 [app/bridge.ts](src/app/bridge.ts)，由 App 适配层装配，源不直接导入。

需要判断兼容性与保证范围时，查阅[项目设计](.rsp/specs/design.md)中的 App 能力边界和稳定契约，不从函数名或上游示例推断支持能力。
