# 离线回放与验证

## 查询页面与解释正文

直接在已保存的 UTF-8 文件上试选择器。下面的命令使用[随包示例](../examples/offline/tests/fixtures/demo/content.html)。

```sh
pnpm exec qysg html query tests/fixtures/demo/content.html --within article --selector p --details --limit 5
pnpm exec qysg html content tests/fixtures/demo/content.html --selector article --exclude '.noise' --explain
```

`query` 报告匹配数 `count` 和非空值数 `nonEmpty`。默认取文本，可用 `--attr href` 检查属性。未命中返回 `empty`，退出 0。`--within CSS` 与书单、目录一样只查首个匹配容器的后代。用 `--details --limit 5` 只看前五项，截断时标记 `truncated: true`，统计仍覆盖全部匹配。`content` 检查首个匹配容器，成功时报告字符串长度，失败时退出 1。选择器无效时按 `html.within`、`html.selector` 或 `html.exclude` 定位参数。显式加 `--details` 才输出匹配值数组或正文。

`--explain` 汇总遍历节点、选择器排除、标签和类名跳过、短广告文本、保留图片和深拷贝次数。`excluded` 按选择器匹配的节点计数，嵌套命中分别计入。用 `--no-classes`、`--sanitize`、`--keep-indent`、`--no-images` 和 `--url` 对照[运行时选项](parsing.md#正文与图片)。`diagnostic.reason` 区分 `container-missing`、`empty`、`empty-after-filter`、`notice` 和 `page-notice`。页面依赖后续请求时，应回放完整场景来核对回退逻辑。

## 回放与统计

用 `inspect --scenarios` 查看默认验证目录下的场景，按作者操作名和来源选择 `file`。路径相对于命令运行目录，可直接交给 `replay` 或 `verify --scenario`。清单损坏时该项标记 `scenario.file`。发现阶段只读清单，`replay` 才加载响应并离线执行。

```sh
pnpm exec qysg source inspect demo --scenarios
pnpm exec qysg source replay tests/fixtures/demo/content.scenario.json --details
pnpm exec qysg source replay tests/fixtures/demo/content.scenario.json --profile
```

`source run`、`source replay`、`source check`、`source verify` 可加 `--profile`。单次执行看 `profile`，验证报告看 `runs[].profile`。统计来自 Node 本次执行，`durationMs` 含运行环境准备与清理。HTTP 的 `ms` 为各次等待和响应处理耗时之和，并发时可能大于总时长。

- 用 `http.requests`、`http.peak`、`dom.parses`、`dom.clones` 检查重复请求、并发峰值、构建和深拷贝次数。WebView 交换见原报告的 `requests`。
- `content` 区分 HTML 和纯文本处理次数，并汇总过滤结果。`store` 记录新建、复用和加入在途任务的次数。`cache` 记录缓存服务的读、写和删除调用。

需要显式指定输入时，`run` 使用与书源定义相同的操作名和 JSON 对象。提供 `--scenario` 时，显式输入须与清单一致。

```sh
pnpm exec qysg source run demo getContent '{"chapterId":"https://example.invalid/chapter/1"}' --scenario tests/fixtures/demo/content.scenario.json
```

命令参数出错时先看 `diagnostic.field` 和 `reason`。遇到 `unsupported-option` 时按 `option` 核对当前命令的 `--help`，例如 `replay` 始终离线，不能加 `--network`。缺少业务字段会报告 `missing-argument`，字段值不合法时看 `invalid-value`。遇到 `unknown-option` 时对照选项表检查拼写。

### 检查同一本书的阅读链路

有列表、详情、目录和正文场景后，用 `pnpm exec qysg source check <id>` 检查各步能否衔接。默认离线，可显式加 `--offline` 或重复传 `--scenario <文件>` 限定候选。先查搜索、再查发现，选取第一本有详情场景的书。用 `--book-url <标识>` 限定目标。详情的目录地址和目录给出的章节标识决定后续输入。每步独立回放，核对已有独立预期。查看 `runs[].evidence.expected`：`missing` 表示未提供预期，链路可继续检查。`unsupported` 表示已有预期无法执行，链路返回 `incomplete`，按 `evidence.missing` 补齐材料或修正规则。

默认检查有匹配样本的首个可读章节。用 `--chapter first`、`middle`、`last` 或从 0 开始的目录索引指定一章。分卷和未购买的 VIP 章节跳过。目录检查索引、标题和章节标识去重。只在授权后使用 `--network`，该模式取 `tests/seeds/<id>.ts` 的搜索种子，缺少时使用发现列表种子，默认读第一本书的首个可读章节。联网与场景选择互斥。

`passed` 表示选中链路通过。缺少可衔接样本或操作时返回 `incomplete`，联网传输失败、超时、429 或 5xx 返回 `inconclusive`，内容和预期不符等错误返回 `failed`。查看 `diagnostic.field` 和 `runs` 定位。通过退出 0，取消退出 130，其余退出 1。要检查所有场景及生成 HTML，请用 `verify`。

### 请求与产物体积

`--profile` 在 `requests[]` 中列出各次 HTTP 的 `ms` 和 `responseBytes`，`profile.http.responseBytes` 为合计。优先计原始字节，缺少原始 body 时按 UTF-8 文本计。回放耗时来自本地执行。

`source run <id> getDiscoveryEntries --profile` 的 `profile.discovery` 给出 App 菜单 JSON 字节数、内嵌页面数和 data URL 累计字节数。CLI 对有页面的发现操作使用交付编译器。测试 API 可在选项中传入 `renderPage`。验证的 `build` 给出目标 HTML、页面脚本和样式的字节数。`pnpm exec qysg build --profile` 按正常构建流程替换专用输出目录，并用 JSON 列出全部源的体积。

## 请求匹配

版本 1 场景和执行报告继续使用 `content` 等操作名，场景参数仍为位置数组。回放按次序匹配请求，失败时从 `diagnostic.code`、`field`、`requestId` 定位。`scenario.input` 表示输入与清单不同，`scenario.requests` 表示请求序列不符。易变 POST 可在录制前声明 `dynamicBody: true`。回放按场景标记忽略整个请求体，源测试应另行核对其业务字段。

遇到 `scenario.requests` 时，按 `requestId` 从 1 开始对照场景中的 HTTP 和 WebView 交换，查看 `diagnostic.reason`。

- `unexpected-request` / `unconsumed-request` 分别表示多发请求或尚有响应未消费，先核对分页和回退分支。
- `transport-mismatch` / `method-mismatch` 分别检查 WebView 调用方式和 HTTP 方法。
- `address-mismatch` 表示脱敏地址已不同。`fingerprint-mismatch` 时检查完整地址、请求头、请求体和重定向策略，整体指纹只能说明组合有差异。

WebView 正文使用浏览器渲染后的 DOM 作为 `webview` 交换材料。用 `identifyRequest('webview', url)` 匹配实际加载地址，回放时在 DOM 片段上运行书源脚本。独立预期按原文顺序计入每张插图。

## 联网录制

`source run --network` 和 `source record --network` 需要站点与操作授权。`qysg record <id>` 从 `tests/seeds/<id>.ts` 的默认导出读取批量联网录制种子。只填写已确认且需要录制的操作，使用具名输入，例如 `getContent: { chapterId }`，并用 `satisfies TestSeeds` 检查类型。种子仅供 Node 录制使用。

## 准备回归材料

每次场景回放都从独立的空缓存开始。可在场景顶层用 `"initialCache": {"频道":"文学"}` 预置公开设置，键使用控件标题，值使用字符串。程序化调用 `runSource` 时，非回放执行可传入 `cache` 服务。CLI 联网执行缺少该服务时，访问源内持久化缓存会报告 `unsupported`。

只有页面文件时，可用 `pnpm exec qysg source import ./page.html --outdir ./candidate` 离线留存。输出的 `path` 是候选目录，里面的 `sample.json` 记录素材和已知元数据。回放需要完整场景，其中包含源、操作、输入、请求指纹和按次序排列的响应。可参照[合成正文场景](../examples/offline/tests/fixtures/demo/content.scenario.json)核对字段。仅有渲染 DOM 时，将其标为 DOM，保留未知项，响应材料按实际采集情况补齐。

要用 `fixture` 冻结回归，先准备和脱敏证据清单、响应、场景和独立预期。预期来自独立观察的页面字段或正文范围，场景和预期引用清单内带 SHA-256 的材料。qysg 仓库的[样本指南](https://github.com/oevery/qysg/blob/main/docs/guides/fixtures.md#agent-材料清单与-fixture-冻结)有完整清单示例。运行 `pnpm exec qysg source import ./evidence/sample.json --format evidence`，取实际返回的 `path`，将其中的 `sample.json` 传给 `pnpm exec qysg source fixture <清单路径> --name content-example --preview`。预览通过后去掉 `--preview` 写入正式目录。原始材料和失败记录留在候选目录。

## 检查结果

将目标测试放在 `tests/sources/demo.test.ts`，通过 `@oevery/qysg-source-kit/testing` 使用 `loadScenario` 和 `replaySource`。默认读取 `tests/fixtures/demo/*.scenario.json`，必需场景缺失时让回归失败。

```sh
pnpm exec vitest run tests/sources/demo.test.ts
pnpm exec qysg source verify demo
```

`verify` 汇总类型、目标源测试、场景回放和实际生成 HTML 的 App 出口检查。`--scenario` 可缩小回放和对应出口的检查范围。需要完整实录和可执行的独立预期时，选定场景并加 `--require-evidence`。证据缺失返回 `incomplete`，核对不符返回 `failed`。

版本 1 场景沿用位置参数，顺序和类型按具名操作字段校验。正文省略书籍地址只给索引时用 `[chapterId, null, index]`。同名 `.expected.json` 的非正文预期使用版本 1、`sourceId`、协议名 `operation`、逐响应 `responseSha256`、`oracle`（`method` 为 `manual` 或 `browser-accessibility-tree`，`observedAt` 为实际观察时间）和 `expected`。以 App 序列化后的字段为准。使用 `/testing` 时，把 `scenarioEvidence(file, scenario)` 返回的 `expectation` 传给 `checkExpectation(result.data, expectation)`，可直接核对作者结果。页面拦截回调的注册由 `verify` 检查。

- `info` 指定要核对的字段，例如 `{"name":"示例","tocUrl":"toc"}`。`gethelp` 使用完整字符串。
- `chapter`、`search`、`find` 和 `getfinds` 可组合 `count`、`first`、`last`、`items`。例如 `{"count":2,"first":{"chapterId":"a","index":0}}`。每项只检查声明的字段，`items` 还要求数量和顺序一致。
- `getfinds` 的直开页可核对 `{"type":1,"page":"list","input":{"tab":"new"}}`。零请求菜单和帮助可用 `source record <id> getDiscoveryEntries --outdir ./candidate` 或将操作换为 `getHelp`。录制生成 `synthetic` 场景，`exchanges` 为空数组。冻结时提供场景和独立预期两份材料，预期填写 `"responseSha256":{}`。普通验证核对两端输出，`--require-evidence` 因缺少网络实录返回 `incomplete`。

回放已有清单时使用 `const result = await replaySource(source, scenario, { profile: true })`，第三个参数可省略。先检查 `result.status`，再用 `result.operation` 收窄 `data`，例如 `content` 对应字符串。

手写输入时用 `runSource(source, 'getContent', { chapterId }, { transport })`，无参操作也在第三位传空对象，例如 `runSource(source, 'getHelp', {}, { profile: true })`。参数校验错误会拒绝 Promise，执行失败看报告的 `diagnostic`。`Operation` 表示作者操作，例如 `getContent`。显式标注结果时可用 `RunResult<'getContent'>`，场景中的操作名用 `Scenario['operation']`。

先看失败项的 `checks[].scenario`，按同一路径找到 `runs[].file` 查看请求和统计，或用该文件单独回放。若只有 App 出口失败，用 `verify --scenario` 复查生成 HTML。失败时可加 `--details`。报告的 `checks[].details` 在可定位时给出首个 TypeScript 诊断的文件、行列和编号，失败测试文件与首个用例名，或构建失败的配置、源文件和阶段。要查看完整工具输出，运行失败项的 `command`；构建可用 `pnpm exec qysg build --outdir <专用目录>` 单独复现。
