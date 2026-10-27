# 书源编写教程

## 前置要求

- Node.js 24
- pnpm 11.4.0（由 package.json 固定）

### Playwright MCP 采样

项目通过 [.codex/config.toml](.codex/config.toml) 配置 `@playwright/mcp@0.0.83`，由 Codex 启动，使用已安装的 Chrome。它是可选开发工具，书源运行时、构建与离线命令不依赖 MCP。其他 Agent 宿主需要自行配置同一启动参数，不会自动读取 Codex 配置。

从仓库根目录打开已信任的项目，让宿主重新连接 MCP；必要时新建会话或重启客户端。配置文件存在不表示当前会话已经取得工具。`codex mcp get playwright --json` 可检查配置加载，实际应能调用 `browser_navigate`、`browser_network_requests`、`browser_network_request` 和 `browser_snapshot`。首次启动会通过 npx 下载固定版本到缓存；不修改项目依赖和锁文件，不自动下载浏览器。

默认启动可见的独立 Chrome 会话，不读取个人 Chrome 登录态，关闭后不保留本次登录态。自动命名文件写入 `tests/fixtures/imports/playwright/`；工具参数 `filename` 的相对路径则相对工作区根目录解析，不受 `--output-dir` 影响，应显式使用 `tests/fixtures/imports/<本次任务>/...`。这些目录由已有 .gitignore 忽略。配置关闭页面注册的额外 WebMCP 工具，不启用额外 devtools 能力；采样所需的网络和快照接口已包含在默认工具中。

每次只采集任务授权的站点、操作与页面，按以下顺序处理：

1. 用 `browser_navigate` 打开目标页面，按页面快照操作搜索、目录或章节。需要登录或验证码时，在该独立浏览器中交由人工完成，再继续；记录 `handoff` 与未取得材料。若需要跨会话复用登录态，另行配置本机资料目录或扩展连接，不把认证信息写入共享配置。
2. 用 `browser_network_requests` 查看本次导航后的请求序号；对入口及必要后续请求分别调用 `browser_network_request`，保存请求/响应头等详情，并用 `part="response-body"` 与 `filename` 单独保存响应体。详情文件可能含 Cookie、授权头或正文秘密，先留本地，整理脱敏后再导入。跨导航前及时保存，未捕获或读取失败的响应保持缺失。
3. 在运行被测源之前，用 `browser_snapshot` 保存可访问性观察，独立核对正文及边界并整理预期。快照仍需检查是否完整；截图、DOM 和快照与 HTTP 响应分别标记，不互相替代。保存的是浏览器暴露的响应内容，不承诺原始压缩线缆字节；文件编码按实际确认，不能只凭 HTTP charset 猜测。
4. 按[材料清单与 fixture 冻结](#agent-材料清单与-fixture-冻结)整理来源、时间、文件摘要、必要转换和独立预期，再执行 import、fixture 预览/冻结、回放及 `verify --require-evidence`。浏览器传输头与 App 请求契约不同的地方明确记录，不能从源执行结果反推请求指纹或预期。

接入验收需要实际调用 MCP，取得已知页面的入口和动态响应、响应体文件与页面快照；仅列出服务或请求不算通过。本地受控页面可以检查连接和导出链路，真实站点采样与 App 人工验收分别记录。登录态和人工验证码交接须在实际使用后才算验证，不由工具支持推断完成。

上游说明：[Playwright MCP](https://github.com/microsoft/playwright-mcp)、[Codex MCP](https://developers.openai.com/codex/mcp)。工具名称及参数以上述固定版本实际暴露的 schema 为准，升级时重新验证响应体导出和现有 evidence 流程。

## 编写书源

### 生成书源

只有网址时，先在任务授权范围内用外部浏览器或已有工具保存页面，再按下一节导入。保存已知来源与采集信息；HTTP 状态、字符集或时间不知道就留空。CLI 不内置浏览器采样、自动登录或过盾。

在仓库根目录可以先预览，再写入：

```sh
pnpm --silent source new demo --name '示例书源' --url https://example.com --method GET --no-find --no-login --preview
pnpm --silent source new demo --name '示例书源' --url https://example.com --method GET --no-find --no-login
```

预览返回 JSON 的 content 字段，不创建文件或目录。写入默认生成 src/sources/demo.ts；--outdir 选择其他目录，已有文件及大小写冲突均拒绝覆盖。方法支持 GET/POST，发现默认开启、登录默认关闭，分别用 --find/--no-find 和 --login/--no-login 控制。名称的引号和反斜杠按原字符串保留。生成文件依赖本项目的 #src/* 映射，不是独立工程。

`pnpm new <id>` 保留交互方式，带完整命令选项时也可非交互运行。四源和生成器统一使用 operations：源返回对象、数组或正文，App 安装器负责协议序列化。骨架请求页面后报告 implementation.todo，完成解析后才移除该检查，不能把默认空结果当作已完成。接口例子见 [fqsk](src/sources/fqsk.ts) 与 [项目设计](.rsp/specs/design.md)。

跨目录导入使用唯一的 `#src/*` 映射，例如 `import { defineSource } from '#src/core/source'`；同模块文件使用相对导入。无需添加 `@` 别名或逐目录的 `index.ts`。

### 填写测试相关变量

填写 testSeeds 的操作输入：search 的 key/page，以及 info/chapter/content 的 URL、find 的分类 URL。录制器调用实际源操作构造请求，不再消费另一份 URL/body 模板。

### 保存页面到本地

> 录制会访问真实网站，需按任务授权执行。已有页面可以先离线导入，不要求解析器完成。原始样本不覆盖，未知采集信息不补造。

`pnpm source import /绝对路径/page.html --outdir /专用候选目录` 只复制已有页面，生成候选 sample.json；源、请求、状态、字符集和时间未知时保持 null。仅 HTML 的导入不能直接作为完整请求回放。

已知信息可加 --source-id、--url、--status、--charset、--captured-at；这些字段只记录提供的信息，不从 HTML 推断采集状态。sample.json 仍没有完整请求证据，不能直接改名为 scenario.json。当解析器尚未完成时，可以先运行实际操作并显式录制，保留已收到的响应作为失败候选；请求失配或网络失败前没有响应时可能没有候选文件。

解析器完成后，`pnpm record <id>` 从 testSeeds 取得操作输入，沿实际操作链取得所有响应，在 `tests/fixtures/<id>/recordings/` 新建 recording 或 candidate 目录。成功场景与失败候选均有 scenario.json 和独立响应文件；请求身份使用方法与完整 URL/body/头的匹配摘要，默认报告不打印这些值，凭据响应头不保存。旧 HTML 保留，生成目录默认忽略，不自动成为测试预期。失败候选可以供修正解析，但不能据此自动生成正确答案。

fqsk 的首个公开章节[真实动态场景](tests/fixtures/fqsk/content-live.scenario.json)关联入口、后续正文响应及实际请求证据；[独立预期](tests/fixtures/fqsk/content-live.expected.json)来自浏览器可读正文摘要，源测试和正式 HTML 入口均核对该摘要。采样曾发现录制成功但正文混入隐藏字符，修复与失败记录见 [operation-replay](.rsp/changes/source-devloop/operation-replay.md#fqsk-live-sample-evidence--2026-10-26)。当前还纳入了另一个已采样章节的实录，范围见[正式真实 fixture 与默认回归](#正式真实-fixture-与默认回归)；冻结样本不代表全站或 App 实机通过。旧合成两请求测试及网页适配场景保留原标记，其中合成请求和 200 状态不冒充真实采集，未知时间等仍未知。

操作录制的响应文本文件统一以 UTF-8 保存，传输解码使用的 charset 和字节 body 独立记录；完整场景加载时严格检查 UTF-8。初始文件导入则保留原始字节，不猜测未知编码。

### Agent 材料清单与 fixture 冻结

Agent 可以使用任务中可用的浏览器、网络工具或已有采样文件取得材料，再整理成统一清单；项目命令不接管浏览器、不自动登录，也不解析任意 HAR/Trace ZIP。登录或验证码需要人工交接时，保留当前材料，完成后继续补齐。不曾捕获的历史请求不能从访问过的网址补造。

清单使用 version=1、kind=import、status=candidate 和可为空的 sourceId，evidence.version=1。evidence.materials 列出受控相对文件名、实际 SHA-256、kind 和 provenance：kind 支持 response/dom/derived/observation/scenario/expected/unknown，provenance 支持 recorded/historical/synthetic/unknown；不要将渲染 DOM 标成原始 response。可选 metadata 保存实际已知的 url/statusCode/charset/capturedAt，未知值为 null。evidence.scenarioFile/expectedFile 指向清单内已列出的场景/预期文件，缺失时为 null；handoff 可为 login、verification 或 null，transformations 记录必要转换，不携带凭据。材料摘要只检查文件关联，不证明来源声明真实。

只有页面时仍可用原 HTML import；有部分清单也可以导入 candidate，并查看 missing。下面的离线示例用现有 fqsk 四份文件准备完整输入，不新增采样、不调用源解析器：

```sh
node --input-type=module <<'JS'
import { createHash } from 'node:crypto'
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const input = mkdtempSync(join(tmpdir(), 'qysg-evidence-input-'))
const files = ['content-live-entry.html', 'content-live-response.html',
  'content-live.scenario.json', 'content-live.expected.json']
const materials = files.map((file) => {
  cpSync(join('tests/fixtures/fqsk', file), join(input, file))
  const sha256 = createHash('sha256').update(readFileSync(join(input, file))).digest('hex')
  return { file, sha256, provenance: 'recorded',
    kind: file.endsWith('.html') ? 'response' : file.endsWith('.scenario.json') ? 'scenario' : 'expected' }
})
writeFileSync(join(input, 'sample.json'), JSON.stringify({
  version: 1, kind: 'import', status: 'candidate', sourceId: 'fqsk',
  evidence: { version: 1, materials, scenarioFile: 'content-live.scenario.json',
    expectedFile: 'content-live.expected.json', handoff: null, transformations: [] },
}, null, 2))
console.log(join(input, 'sample.json'))
JS
```

使用脚本实际输出的清单路径导入，再用 import 返回的候选路径冻结；以下绝对路径是需替换的示意参数：

```sh
pnpm --silent source import /材料目录/sample.json --format evidence --outdir /专用候选目录
pnpm --silent source fixture /候选目录/sample.json --name content-example --preview
pnpm --silent source fixture /候选目录/sample.json --name content-example
pnpm --silent source verify fqsk --scenario tests/fixtures/fqsk/content-example.scenario.json --require-evidence
```

导入不要求源存在，返回 candidate/退出 0，missing 列出资料缺口；缺少真实请求不妨碍先开发解析。fixture 预览不写盘，资料不齐返回 incomplete/退出 1；创建要求完整场景、正文独立预期及输入摘要，输出 created 只表示材料就绪。默认输出到 tests/fixtures/<id>/，--outdir 可指定专用源样本目录。命名冲突（含大小写）拒绝覆盖；响应与预期先就绪，完整 scenario 最后发布，失败清理本次新文件，旧样本保留。

已有场景但尚缺后续响应时，保留 scenarioFile，materials 只列实际取得的文件；导入会保留场景与已有材料，并报告 scenario.responses/expected.responses 缺口。补齐文件和对应清单后再冻结。已列材料的文件丢失、摘要错误或路径越界仍属于失败，不会借“部分材料”跳过检查。已有场景的 evidence.materials 与外层清单必须有一致的逐响应摘要和来源，冲突明确拒绝，不能将 historical/synthetic/unknown 静默改为 recorded。

场景中 response.fileEncoding 描述响应文件实际使用的文本编码：旧快照缺省为 utf-8；保存原始 GBK 字节时显式设为 gbk。HTTP 字符集（exchange.charset、response.charset 或材料 metadata.charset）不能替代文件编码，因为旧录制会把解码文本保存为 UTF-8。冻结保留原始字节及 fileEncoding，回放按该编码严格解码；重新 record 会保存 UTF-8 文本，并将新文件的 fileEncoding 标为 utf-8。未知文件编码不要猜测，先作为部分材料保留，确认后再整理场景。

正文预期字段为 version/sourceId/operation=content、semanticSha256、semanticLength、paragraphCount、oracle 和 responseSha256。oracle.method 当前支持 browser-accessibility-tree，observedAt 是已知观察时间；responseSha256 的键是相对场景目录的响应文件名。normalization 有两个固定选项：fqsk 既有的 remove-leading-aabook_readfile-and-all-whitespace，以及三源真实正文观察使用的 trim-lines-preserve-whitespace。后者统一 CRLF/CR 为 LF，逐行 trim 并清理整体首尾，保留行内空格和同名协议文本；不移除正文中的 aabook_readfile。字符摘要与段数分别核对，不将去全部空白推广到英文间隔或图片结构。未知方法或缺预期仍可保留候选，但不能冻结；严格 verify 对未知规则保持 incomplete。默认 verify 保留既有本地检查语义并报告 unsupported。其他操作以独立确认的字段/链接断言核对，再由正式 HTML 对照验证装配与序列化。

浏览器快照可能把正文容器内的翻页链接、序号或作者说明一起展示，整理预期时先独立确认正文与界面装饰的边界，保留原观察和失败候选；不能根据源的输出删改预期。实际三源采样、当前支持范围和剩余认证/设备缺口见 [source-live-acceptance](.rsp/changes/source-live-acceptance.md)。69xku 的新正文入口会在脚本中携带 Base64 UTF-8 数据，源只读取已确认的数据格式，不执行站点脚本；旧静态正文继续兼容。

verify 会读取场景旁同名的 .expected.json，实际核对 Node 与正式 HTML 正文；资料摘要或内容不匹配时，即使源测试通过也会失败。runs[].evidence 分别列出 provenance、requests、expected、appExpected、missing、live/device；未执行在线与设备检查固定为 not-run。requests=complete 表示该声明范围内的 recorded 场景具有非空交换、采集时间、字符集，且新增逐响应来源不含合成/未知材料，不证明全站请求已被完整捕获。来源由采集者声明，摘要和回放无法独立认证其真实性。

默认 verify 保留旧场景的本地通过语义，缺独立预期会如实报告 missing；--require-evidence 对全部所选场景要求完整真实证据与已执行的独立预期核对，缺项为 incomplete，资料或实际核对错误为 failed。默认场景同时含历史适配与真实实录，且非正文没有正文预期；要求正文严格证据时应显式选择对应场景，不能排除其他项后宣称整源的所有操作都完成了同一种证据检查。

采样登录态与原始敏感材料留在本地，Agent 应先整理脱敏输入；冻结会排除已知凭据响应头，但不能自动发现任意正文内的凭据。浏览器登录后取得正文不证明 App 登录已支持。人工设备验收在已有 Change/Group Verify 中记录实际导入的 HTML/JSON 摘要、App/系统版本、步骤、结果与失败；临时 verify 构建不是实际导入产物。

### 正式真实 fixture 与默认回归

正式回归位于 `tests/fixtures/<id>/`，不依赖已忽略的 `imports/` 或临时验收脚本。候选 `sample.json` 可以继续保留 candidate 状态；是否进入默认回归取决于正式场景和测试入口，不靠原候选原地改名或修改状态。

| 源 | 正式真实场景 | 独立断言 |
| --- | --- | --- |
| 69xku、po18x、alicesw | 各自的 search-live、info-live、chapter-live、content-live、find-live | 搜索/发现首项书名与链接，详情书名与书籍/目录地址，完整有序目录链接及全部标题，正文摘要/字符数/段数 |
| fqsk | content-live、content-live-462751 | 两个章节各自的两响应请求链及浏览器独立正文预期；其他操作仍为历史样本，不升级采集来源 |

场景名对应同名 `.scenario.json`，正文另有 `.expected.json`；三源非正文的事实保存在 `live.observations.json`，来自独立页面材料，不从解析结果反推。原始观察采集于源首次执行前；alicesw 的搜索书名在首次验收失败后，经独立 DOM 顺序审计移除界面序号才固定，不能把最终观察版本统称为源执行前完成。原审计未记录具体时间，不补造时间戳；原观察、失败与审计路径见正式 observations 的来源说明，正文预期未变。场景记录正式响应和观察文件摘要、原材料关联、文件编码、采集时间及必要转换。新增正式响应逐字节保留原材料，场景元数据省略冗余 Base64 body，仅保留 content-type 响应头；原始传输元数据留在本地采样历史中。

`tests/sources/recorded.ts` 提供显式场景清单和独立事实检查，供四源测试与 `tests/app/entry.test.ts` 共用。缺文件直接失败，不根据目录里剩余文件悄悄减少回归。po18x 的 chapter-live 保留 9 页、178 章的完整顺序，不只核对第一页或首章；其余两源同样核对完整目录。超时、503、循环目录、错误编码、验证页等合成反例继续保留，它们测试失败契约，不冒充真实采集。

`pnpm test` 默认执行这些源与正式 HTML 回归；`pnpm --silent source verify <id>` 自动发现相应顶层场景，并执行目标源的独立断言。只要求正文严格证据时，例如：

```sh
pnpm --silent source verify po18x --scenario tests/fixtures/po18x/content-live.scenario.json --require-evidence
pnpm --silent source verify fqsk --scenario tests/fixtures/fqsk/content-live.scenario.json --scenario tests/fixtures/fqsk/content-live-462751.scenario.json --require-evidence
```

这些是已有真实材料的离线回归，不重新联网，也不证明站点当前状态、原生登录或 App 实机通过。

### 完成书源

手动或使用 AI 填充 `src/sources/<id>.ts` 中的 `TODO`。书源测试放在 `tests/sources/<id>.test.ts`，运行 `pnpm exec vitest run tests/sources/<id>.test.ts`；跨源改动运行 `pnpm test`。

`pnpm typecheck:runtime` 严格检查核心、App 适配与全部四源，`pnpm typecheck:tools` 检查 Node 工具与相关测试，后者沿用基础非 strict 设置。当前两个命令不代表所有运行时测试均完成类型检查；打包成功也不等于类型正确。

### 离线执行与排错

仓库提供四源的 info.scenario.json，使用历史 HTML 和显式合成 HTTP 元数据。例如：

```sh
pnpm --silent source run fqsk info '["https://aabook.xyz/book-6580.html"]' --scenario tests/fixtures/fqsk/info.scenario.json
```

默认 stdout 为版本化 JSON 摘要，`--details` 才输出解析结果。回放检查源/操作输入、方法、已编码 URL/body/头和请求次序，多余请求、未消费响应或缺样本均失败，不回退到网络。回放成功表示该场景的请求及解析通过，独立关键结果仍需测试断言；不证明站点现时可用。

`source replay` 是要求 --scenario 的离线入口；`source record <id> <operation> '<JSON数组>' --outdir <目录>` 调用同一录制服务，仍需 --network 或已有 --scenario。run 的 --record 写法继续可用。输入模式冲突或命令不支持的选项会失败，不能以 --network 覆盖一个回放场景。

排错时先看 diagnostic 的 code、field、requestId，再定位场景中的对应响应。--details 另提供 requests[].match：实际请求方法、查询值脱敏的地址及覆盖完整请求的指纹；不打印原始请求头或 body。编码错误可从错误路径、查询键和与冻结场景的指纹差异定位，解析错误可读取候选目录下 response-N.html。敏感页面和正文只在本地按需读取，不复制到共享报告。

确需联网时显式加 `--network`；记录单个操作时再加 `--record --outdir /专用记录目录`。默认单请求等待 10000ms、操作截止 30000ms、目录页数上限 100，分别用 `--request-ms`、`--operation-ms`、`--max-pages` 调整；实际预算写入报告。默认页数覆盖现有离线样本，不承诺每本在线长目录均能在默认预算内完成。

失败诊断区分 HTTP/解析/编码、请求不匹配、分页循环、预算、超时、取消及未支持能力，并带请求序号或字段路径。SIGINT 形成非成功取消；超时/取消后忽略迟到响应，不提交成功记录。本地无法模拟 App WebView 登录、过盾和特殊协议时报告 unsupported，不静默使用普通 fetch。

### 验证与 AI 使用顺序

```sh
pnpm --silent source help
pnpm --silent source verify fqsk
pnpm --silent source verify fqsk --scenario tests/fixtures/fqsk/info.scenario.json
```

verify 汇总两套现有类型检查、tests/sources/<id>.test.ts、所选场景回放、完整候选构建及 App 出口对照。默认场景为 tests/fixtures/<id>/ 顶层的 *.scenario.json；可重复 --scenario 指定多个文件，不自动消费 recordings 中的失败候选。App 检查执行实际 HTML，通过原生边界替身核对初始化、帮助、选定操作的请求和序列化。构建写独立临时目录后清理，默认 dist 不变；类型检查和构建覆盖全仓，其他源错误也可能阻止本次验证。

源测试负责独立确认的书名、链接、章节或正文预期；回放只消费给定请求和响应，不自动把解析输出当正确答案。已关联的正文 .expected.json 另由 verify 在 Node 与正式 HTML 核对。fqsk 默认发现两个真实正文与历史 info，共 3 个场景；其他三源各自默认发现五操作实录与历史 info，共 6 个场景。源测试及正式 HTML 测试均执行[正式真实 fixture](#正式真实-fixture-与默认回归)的独立断言；这仍不代表所有操作都已在线复测或 App 实机验收。

全部适用检查通过才返回 passed/退出 0；缺源测试、缺回放场景或有跳过时为 incomplete/退出 1，编译、测试工具报错（包括空测试文件）或其他检查失败为 failed/退出 1。SIGINT 为取消/退出 130。每个外部检查工具等待上限为 30 秒；源回放和 App 异步检查复用请求/操作预算，--operation-ms 不是整条 verify 的总耗时。完整构建和同步代码不承诺强制抢占。工具失败可按 checks[].command 单独运行查看编译或测试详情。

维护者与命令型 AI 使用同一顺序：

1. 外部保存页面后 import，保留真实、合成和未知信息；没有源或解析器也可开始。
2. new --preview 检查骨架，再写入。参照 core/source.ts 的内部模型和现有源实现 operations。
3. 根据独立请求证据建立场景，使用 run/replay；需要保留响应时加 --record --outdir。不能为了跑通而捏造请求或响应。
4. 通过诊断与候选响应定位 TODO、编码或字段错误，修正后用同一冻结场景再次运行。
5. 为关键结果补独立测试，再 verify；failed 或 incomplete 都不能当作完成。发布仍是另行授权的动作。

工具复用现有浏览器、命令和文件；可选的 Playwright MCP 只负责 Agent 采样，离线开发与验收不依赖 MCP 或模型 SDK。当前隔离任务验证了流程可用，没有测量 AI 轮次或耗时收益。源和测试代码仍须遵守离线约定，这些命令不构成任意代码沙箱。

### 产物生成

`qysg.config.ts` 文件为项目所需部分配置存放位置，可以按需修改。

**一定要修改 `qysg.config.ts` 文件中的 `BASE_URL` 为自己的网址。**

运行 `pnpm build` 命令生成最终的产物，`dist/html` 文件夹中为书源 html，`dist/json` 文件夹为生成的 json 文件。

## 部分函数介绍

**部分介绍可能已经过时，推荐查看常用函数文件来获得最佳体验**

### `src/app/bridge.ts`

此文件实现原生桥接、HTTP、缓存、Cookie 和 getHelp()，由 `src/app/install.ts` 装配。源通过上下文请求与可用能力，不导入桥接、不依赖旧全局服务。项目封装与官方参考函数有部分区别。
主要为需要 `JSON.stringify` 的参数在内部自动实现，无需再调用时传入。部分方法优化了封装和参数。

### `src/core/encoding.ts`

此文件为纯 TS 实现的编码转换函数，不再需要 `FlutterJSBridge.utf8ToGbkUrlEncoded` 转换字符编码，使用 `percentEncodeGBK(str)` 即可转换为 GBK 编码的 URL 参数用以适配 GBK 编码网站的搜索。

编码仅承诺 UTF-8/GBK。不可表示字符会抛出 EncodingError，不会静默删除；其他旧标签仍保留类型与入口，但明确拒绝，不代表支持全编码。

### `src/core/html.ts`

此文件是一个简单的 html 解析和操控工具，提供了类似于 JQuery 的 API 来查找和解析元素。默认不再使用 JQuery 远程脚本，而是使用这个轻量高效的替代品。

**后文提到的 Q 对象即为使用此工具返回的对象。**

此文件中函数不再需要 `.trim()` 来去除空格，已经内置。

### `src/core/runtime.ts`（操作上下文）

四源通过每次调用的 ctx 使用页面服务；纯解析工具归 `src/core/parsing.ts`。Node 为该调用提供独立 DOM，与 App 共用请求和解析代码。

#### `parsePage`

此函数为将请求获取的网页数据解析为 Q 对象，可选发送调试数据到 App。

大多数情况下无需使用此函数。

#### `fetchPage`

此函数为通用的网页数据获取函数。

此函数高度封装，默认情况下可以直接使用此函数发起请求并返回 Q 对象。大大节省书源文件中高度重复的代码。

可选发送调试数据到 App。

### `src/core/parsing.ts`

#### `replacePlaceholders`

此函数为通用 `{{name}}` 占位符替换函数。默认情况下无需使用此函数。

#### `resolvePagination`

此函数为 `{{page}}` 分页占位符替换函数，大多数情况下发现的占位符可以使用此函数替换。

#### `resolveUrl`

从函数将相对路径转为绝对路径并且编码

#### `extractChapters`

此函数为通用章节提取函数，适配大多数情况。

#### `extractContent`

此函数为通用正文提取函数，适配大多数情况，删除大多数广告。
