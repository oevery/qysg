# 样本证据与正式回归

本指南说明仓内样本格式、冻结步骤和各源覆盖范围。消费项目的回放命令和结果判读见[离线验证](../../skills/qysg-source-authoring/references/offline-verification.md)。

从仓库根目录运行以下命令。只有已有材料无法覆盖新回归时，才需要生成 fixture。仅有页面文件时，可以先离线导入候选：

```sh
pnpm --silent source import /绝对路径/page.html --outdir /专用候选目录
```

离线场景可用 `initialCache` 提供字符串键值对，Node 和正式 HTML 回放各自初始化独立缓存。例如 alicesw 历史录制使用 `{"访问线路":"02 海外永久地址"}`，仅记录公开设置。

导入保留原始字节，未知请求信息留空。完整回放还需要操作输入、请求次序和对应响应。已有实现且获准联网时，`pnpm record <id>` 从 `sources/tests/seeds/<id>.ts` 的默认导出取具名输入，在 `sources/tests/fixtures/<id>/recordings/` 保存新场景或失败候选。

## Agent 材料清单与 fixture 冻结

将已有采样文件或 [Chrome DevTools CLI 导出的材料](sampling.md)整理成统一清单。登录或验证码需要人工交接时，保留当前材料，完成后继续补齐。不曾捕获的历史请求不能从访问过的网址补造。

### 准备材料清单

清单沿用 sample.json 的候选格式：

| 字段 | 内容 |
| --- | --- |
| `version`、`kind`、`status`、`sourceId` | 分别为 1、import、candidate 和可为空的源 ID |
| `evidence.version` | 1 |
| `evidence.materials` | 每份材料的受控相对文件名、实际 SHA-256、kind、provenance 及可选 metadata |
| `evidence.scenarioFile`、`evidence.expectedFile` | 清单内已列出的场景与预期文件名；缺失时为 null |
| `evidence.handoff` | login、verification 或 null |
| `evidence.transformations` | 必要转换说明，不携带凭据 |

材料 `kind` 支持 response、dom、derived、observation、scenario、expected、unknown；`provenance` 支持 recorded、historical、synthetic、unknown。不要将渲染 DOM 标成原始 response。可选 `metadata` 保存实际已知的 url、statusCode、charset、capturedAt，未知值为 null。材料摘要只检查文件关联，不证明来源声明真实。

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
  cpSync(join('sources/tests/fixtures/fqsk', file), join(input, file))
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

### 导入与冻结

使用脚本实际输出的清单路径导入，再用 import 返回的候选路径冻结；以下绝对路径是需替换的示意参数。`fixture` 默认向正式目录写文件，先用 `--preview` 核对；仅试用时可通过 `--outdir` 选择专用源样本目录，并在 verify 中使用实际输出的场景路径。

```sh
pnpm --silent source import /材料目录/sample.json --format evidence --outdir /专用候选目录
pnpm --silent source fixture /候选目录/sample.json --name content-example --preview
pnpm --silent source fixture /候选目录/sample.json --name content-example
pnpm --silent source verify fqsk --scenario sources/tests/fixtures/fqsk/content-example.scenario.json --require-evidence
```

导入不要求源存在，返回 candidate/退出 0，missing 列出资料缺口；缺少真实请求不妨碍先开发解析。fixture 预览不写盘，资料不齐返回 incomplete/退出 1；创建要求完整场景、独立预期及输入摘要，输出 created 只表示材料就绪。默认输出到 sources/tests/fixtures/<id>/，--outdir 可指定专用源样本目录。命名冲突（含大小写）拒绝覆盖；响应与预期先就绪，完整 scenario 最后发布，失败清理本次新文件，旧样本保留。

发现菜单和帮助在零请求下成功执行时，`source record` 保存 `synthetic` 场景，`exchanges` 为 `[]`。冻结清单只需列出场景和独立预期及其摘要，预期填写 `"responseSha256":{}`。严格验证仍报告缺少 `requests.recorded`。

已有场景但尚缺后续响应时，保留 scenarioFile，materials 只列实际取得的文件；导入会保留场景与已有材料，并报告 scenario.responses/expected.responses 缺口。补齐文件和对应清单后再冻结。已列材料的文件丢失、摘要错误或路径越界仍属于失败，不会借“部分材料”跳过检查。已有场景的 evidence.materials 与外层清单必须有一致的逐响应摘要和来源，冲突明确拒绝，不能将 historical/synthetic/unknown 静默改为 recorded。

录制按请求发起顺序保存交换。含时间戳等易变字段的 POST 可声明 `dynamicBody: true`，冻结保留 `request.dynamicBody`。仅场景中带此标记的 POST 忽略整个请求体，仍核对方法、地址、头、重定向和顺序。请求体中的业务字段需由源测试单独核对。

### WebView 正文

在浏览器保存渲染后的正文及脚本定位当前章所需的祖先节点。按页面实际可见顺序独立记录文字、图片地址和段落位置。这类场景的 `request.method` 为 `webview`，通过测试入口的 `identifyRequest('webview', url)` 生成指纹。有自定义请求头时传入第三个参数 `{ headers }`。HTML 材料标为 `dom`，`response.file` 引用该文件。

离线回放为同步脚本提供 `location` 和可查询的 DOM 片段，只支持按 URL 加载并执行脚本。页面样式计算、图片加载与登录态需要在线或实机确认。预期摘要按可见段落顺序插入独占一段的 `<img src="完整地址" />`，每张插图计一段。章末交互按钮由 App 出口测试单独覆盖。

### 文件编码与独立预期

场景中 response.fileEncoding 描述响应文件实际使用的文本编码：旧快照缺省为 utf-8；保存原始 GBK 字节时显式设为 gbk。HTTP 字符集（exchange.charset、response.charset 或材料 metadata.charset）不能替代文件编码，因为旧录制会把解码文本保存为 UTF-8。冻结保留原始字节及 fileEncoding，回放按该编码严格解码；重新 record 会保存 UTF-8 文本，并将新文件的 fileEncoding 标为 utf-8。未知文件编码不要猜测，先作为部分材料保留，确认后再整理场景。

正文预期字段为 version/sourceId/operation=content、semanticSha256、semanticLength、paragraphCount、oracle 和 responseSha256。浏览器可访问性树使用 browser-accessibility-tree，observedAt 是已知观察时间；responseSha256 的键是相对场景目录的响应文件名。可访问性树的 normalization 支持两种规则：fqsk 既有的 remove-leading-aabook_readfile-and-all-whitespace，以及三源真实正文观察使用的 trim-lines-preserve-whitespace。后者统一 CRLF/CR 为 LF，逐行 trim 并清理整体首尾，保留行内空格和同名协议文本；不移除正文中的 aabook_readfile。字符摘要与段数分别核对，不将去全部空白推广到英文间隔或图片结构。alicesw 新版阅读页使用 `reader-dom-lines` 配合 `visible-reader-lines`，核对可见行时忽略采样中位置不同的 U+200B、U+200C、U+2063，并排除正文末尾附带 `qysgAction` 的 SVG 按钮。正文插图仍参与摘要，完整输出仍需通过 Node 与生成 HTML 的一致性检查。未知方法或缺预期仍可保留候选，但不能冻结；严格 verify 对未知规则保持 incomplete。默认 verify 保留既有本地检查语义并报告 unsupported。其他操作以独立确认的字段/链接断言核对，再由正式 HTML 对照验证装配与序列化。

浏览器快照可能把正文容器内的翻页链接、序号或作者说明一起展示，整理预期时先独立确认正文与界面装饰的边界，保留原观察和失败候选；不能根据源的输出删改预期。实际三源采样、覆盖范围和认证等限制见 [source-live-acceptance](../../.rsp/archives/2026-10-31_source-live-acceptance.md)。

### 验证与人工交接

`verify` 读取场景旁同名的 `.expected.json` 或场景摘要绑定的 `live.observations.json`，按[独立预期格式](../../skills/qysg-source-authoring/references/offline-verification.md)核对 Node 与正式 HTML 的结果。两种预期同时存在时报告 `evidence.duplicate`；资料摘要或内容不匹配时，即使源测试通过也会失败。runs[].evidence 分别列出 provenance、requests、expected、appExpected、missing、live/device；未执行在线与设备检查固定为 not-run。requests=complete 表示该声明范围内的 recorded 场景具有非空交换、采集时间、字符集，且新增逐响应来源不含合成/未知材料，不证明全站请求已被完整捕获。来源由采集者声明，摘要和回放无法独立认证其真实性。

默认 verify 保留旧场景的本地通过语义，缺独立预期会如实报告 missing；--require-evidence 对全部所选场景要求完整真实证据与已执行的独立预期核对，缺项为 incomplete，资料或实际核对错误为 failed。严格检查覆盖所选场景，混合合成场景时报告证据不足。

采样登录态与原始敏感材料留在本地，Agent 应先整理脱敏输入；冻结会排除已知凭据响应头，但不能自动发现任意正文内的凭据。浏览器登录后取得正文不证明 App 登录已支持。人工设备验收在已有 Change/Group Verify 中记录实际导入的 HTML/JSON 摘要、App/系统版本、步骤、结果与失败；临时 verify 构建不是实际导入产物。

在仓库根目录运行 `pnpm --silent source check yaoluku --profile` 可核对同书衔接。AliceSW 和要撸小说有完整链路。PO18X 的列表与详情取自不同书籍，FQSK 缺少列表场景，这两组默认链路报告 `incomplete`。

## 正式真实 fixture 与默认回归

正式回归位于 `sources/tests/fixtures/<id>/`，不依赖已忽略的 `imports/` 或临时验收脚本。候选 `sample.json` 可以继续保留 candidate 状态；是否进入默认回归取决于正式场景和测试入口，不靠原候选原地改名或修改状态。

| 源 | 正式真实场景 | 独立断言 |
| --- | --- | --- |
| yaoluku、po18x、alicesw | 各自的 search-live、info-live、chapter-live、content-live、find-live | 搜索/发现首项书名与链接，详情书名与书籍/目录地址，完整有序目录链接及全部标题，正文摘要/字符数/段数 |
| fqsk | content-live、content-live-462751 | 两个章节各自的两响应请求链及浏览器独立正文预期；其他操作仍为历史样本，不升级采集来源 |

场景名对应同名 `.scenario.json`，正文另有 `.expected.json`；三源非正文的独立事实保存在 `live.observations.json`。[显式场景清单与事实检查](../../sources/tests/sources/recorded.ts)由四源测试和[正式 HTML 入口测试](../../sources/tests/app/entry.test.ts)共用，缺文件直接失败，不根据目录里剩余文件减少回归。超时、503、循环目录、错误编码、验证页等合成反例继续保留，测试失败契约，不冒充真实采集。

`po18x` 顶层场景使用 PO18文学的 UTF-8 页面，目录按「全部章节列表」核对。旧站的 GBK 表单、分页目录和历史样本保留在 [legacy](../../sources/tests/fixtures/po18x/legacy/)，仅参与离线回归。

alicesw 顶层场景的搜索、详情、目录和发现使用 2026-12-01 的 API 响应；`content-live` 和 `content-illustrated` 回放 2026-12-24 的脱敏 HTTP 响应，取票结果使用无效示例值，正文保存为解码后的明文。独立预期来自 2026-12-22 采集的阅读器 DOM，分别覆盖 469 段纯文字和 282 段文字加两张插图，`info.scenario.json` 另覆盖旧书籍地址迁移。改版前的完整场景与 HTML 保留在 [legacy-202610](../../sources/tests/fixtures/alicesw/legacy-202610/)。JSON 响应可直接保存为 `.json`。

2026 年 10 月真实回归范围、完整目录数量及独立观察的审计边界，见 [source-live-acceptance](../../.rsp/archives/2026-10-31_source-live-acceptance.md#默认真实回归)；fqsk 首个真实正文的隐藏字符修复见 [operation-replay](../../.rsp/archives/source-devloop/2026-10-31_operation-replay.md#真实正文验收)。原始观察与后续审计版本必须区分，不把修正后的预期统称为源首次执行前完成，也不补造未知时间。

`pnpm test` 默认执行这些源与正式 HTML 回归；`pnpm --silent source verify <id>` 自动发现相应顶层场景，并执行目标源的独立断言。只要求正文严格证据时，例如：

```sh
pnpm --silent source verify po18x --scenario sources/tests/fixtures/po18x/content-live.scenario.json --require-evidence
pnpm --silent source verify fqsk --scenario sources/tests/fixtures/fqsk/content-live.scenario.json --scenario sources/tests/fixtures/fqsk/content-live-462751.scenario.json --require-evidence
```

这些是已有真实材料的离线回归，不重新联网，也不证明站点当前状态、原生登录或 App 实机通过。
