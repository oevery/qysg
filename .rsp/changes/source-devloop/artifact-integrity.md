---
kind: fix
summary: 实现完整候选构建、JSON 字段往返、源身份及实际路径校验、输出切换与失败恢复，补齐真实进程和同进程重建回归；保留 App 与在线样本验收边界。
---

# Change: source-devloop/artifact-integrity

后续源协议和本地执行能力见 [operation-replay](operation-replay.md)；该 Change 记录最新组合的 154 项回归及最终 HTML/JSON 核对，本文的原候选证据仍按原范围保留。

目录迁移说明：本文原路径与验收记录属于迁移前候选；构建服务现位于 src/node/build.ts，测试位于 tests/node/build.test.ts。当前布局与迁移后组合验证见 [source-layout](source-layout.md)，本 Change 的历史证据与复审结论保留。

## Proposal
使正式构建成功意味着源身份正确、HTML/索引完整且 JSON 数据准确，失败保护旧产物。实现位于 scripts/build.ts、scripts/build-service.ts 和 tests/build.test.ts；JSON 直接序列化，移除 templates/json.ejs。可独立实施和回退，参见 [Group Brief](00-brief.md)。

历史缺陷：原主流程先删除 dist，单源失败仅记录错误仍输出剩余合集；原 JSON EJS 使用 HTML 转义，A&B 得到 A&amp;B，换行和部分反斜杠导致 JSON.parse 失败。实施前已在隔离小仓库运行真实进程复现；本次增加身份校验和写入/切换故障反例，结果见 Verify。

不包括部署、构建缓存平台、hash 发布体系、SDK 包发布或调试台静态报告。本 Change 的本地构建完整性边界已实施并通过必要检查，外部验收范围见 Limits。

## Spec
### MODIFIED
- Requirement: 所有已发现源成功才可完成构建；单源编译失败、空源集、元数据错误及写入/切换失败给出非零退出和可定位原因，不发布部分合集。
- Requirement: 候选产物全部验证后才替换 dist；切换失败尝试恢复上次有效输出，不混合新旧产物。恢复本身也失败时保留旧产物备份并报告路径，不承诺断电级事务或跨文件系统原子性。
- Requirement: JSON 使用对象序列化，特殊字符逐字往返；源 ID 合法唯一、与文件身份一致，输出不能逃逸候选目录；单源/合集和 HTML 一一对应，JSON 发布元数据不含 testSeeds。
- Requirement: 元数据读取不触发源运行时；产物验收加载最终 HTML 的实际 App 入口，不依赖构建器自己的成功计数。

### Acceptance
#### Scenario: 完整产物
- GIVEN 本 Change 选定候选版本的四源及有效配置。
- WHEN 正式 pnpm build。
- THEN 四个预期 HTML、四个单源 JSON 及四源 all.json 准确对应，所有 JSON 可解析；独立 HTML 入口可调用且没有 Node/测试/CLI 依赖。

#### Scenario: 故障与旧输出
- GIVEN 隔离输出中的旧有效产物和单源错误、重复/非法 ID、无源或模拟写入/切换故障。
- WHEN 正式构建入口失败。
- THEN 退出非零，旧产物摘要不变或恢复原状，正式输出没有部分新内容，错误能定位阶段/源。

#### Scenario: JSON 往返
- GIVEN 元数据含中文、&、单双引号、换行和反斜杠。
- WHEN 构建并独立解析单源与合集。
- THEN 字段与输入一致，无 HTML 实体替换或无效 JSON。

## Design
先发现源集，按输入目录、已发现源文件及配置的真实路径检查输出的双向重叠，再校验非空源集、必需/可选元数据、ID 的字母数字格式、保留名 all、大小写不敏感唯一性及文件名一致性。每次 buildSources 调用通过现有 tsx 注册独立 namespace，读取配置、源及其依赖后在 finally 注销加载器，不仅刷新入口 URL，也不增加进程或依赖。

生成到输出父目录下的临时候选，等待所有并行源任务结束，任一失败均拒绝切换；落盘后重新读取文件集合、JSON 字段，并核对当前模板无属性内联脚本与本次编译 bundle 完整一致且只出现一次；注释中的标签不作为入口。该核对服务于本项目固定模板，不宣称是通用 HTML 语义验证器。JSON 直接映射对象并 JSON.stringify，HTML 保持现有模板和 ES2017 目标。

完整候选通过后将旧目录移至同一临时目录的 previous，再把候选目录重命名为正式输出。切换失败恢复 previous；恢复也失败则保留 previous 并非零退出，避免 finally 删除唯一旧副本。成功后的清理失败仅返回警告。默认输出和 --outdir 采用同一完整替换语义，--outdir 只供专用输出目录；真实路径校验保护项目输入，禁止直接使用符号链接输出。调用者须串行构建同一目标，不提供并发写入协议。

故障注入使用隔离小仓库，通过真实 scripts/build.ts 进程入口检查退出状态和旧输出摘要；只在独立进程预加载器中替代 fs 的写入、重命名或清理边界，不在生产服务增加测试钩子。

运行时源契约和浏览器接线归 runtime-core，本 Change 只调用其选定候选版本中已经存在的源元数据/打包入口，不复制源模型或自行注册函数。选定版本通过本 Change 的构建、故障和公开入口验收即可独立完成，不等待新 runtime；最终 runtime/构建组合复验归 Group Brief 的 Integration 条件，不把旧入口证据沿用为新组合已通过。

可调用 buildSources({ outdir? }) 位于 scripts/build-service.ts，无 process.exit 副作用，返回元数据、输出位置和清理警告；scripts/build.ts 仅处理参数、报告及退出码。供后续统一 CLI 复用，不增加框架或依赖。回退仅影响本地生成流程，不改变源解析。当前事实已写回 design，导航更新于 CONTEXT，构建命令说明更新于 AGENTS。

## Tasks
- [x] 冻结四源身份并建立 JSON 特殊字符及隔离构建故障反例。
- [x] 实现源身份/路径校验和对象 JSON 序列化。
- [x] 实现候选生成、完整性校验、切换与失败恢复，实际错误返回调用入口。
- [x] 独立解析索引并加载正式 HTML 验证入口，不只检查文件存在或日志数量。
- [x] 完成选定候选版本的构建与入口验收，记录代码基线及适用范围，更新 design 的构建失败行为。后续最终组合复验仍归 Group。

## Verify
### Prior evidence
既有静态构建路径与离线 EJS 渲染反例迁入本 Change。实施前真实构建入口的两个反例均失败：特殊字符导致 JSON.parse 报控制字符错误；beta.ts 引用 Node 模块不能浏览器打包时，原命令仍以 0 退出并产出仅含 alpha 的合集。两次故障均在隔离目录执行，未破坏仓库 dist。

### Required
- [x] 临时目录中的真实构建入口测试：单源失败、重复/非法 ID、空源集和切换故障；验证非零退出与旧输出摘要。
- [x] pnpm test、变更 TS/JS 定向 eslint；有新核心类型范围时执行相应类型检查。
- [x] pnpm build 后独立核对四源文件身份、JSON 字段往返和 URL 对应关系。
- [x] 在选定候选版本中加载最终 HTML，从 window 入口通过真实桥接到 callHandler 替身；记录 bundle 内容与体积。仅证明该版本，不要求另一个 Change 先合并。

### Implementation evidence — 2026-10-25
以下是 review 修复前候选的历史证据；当前候选以本节后的 Review corrections 为准，旧通过结果不能证明新增边界。

- 选定基线：HEAD `71077dd3e36622852cacad6583893bb1177f5506` 加本地 runtime-core 候选及本次构建改动。构建输入的 18 个文件（package/锁文件、配置、build*.ts、模板、四源、utils 与类型声明）按路径排序、以路径和内容的 NUL 分隔串计算 SHA-256：`6398f627a932165b345792beafcf375df40641054b0475f42fc841b5262242ff`。没有提交候选，不能将此证据沿用于未来迁移版本。
- `pnpm test`：7 文件、85 通过、0 跳过。新增 `tests/build.test.ts` 23 项，使用真实构建生成旧版本，再注入单源打包失败、非法/保留/重复/大小写碰撞 ID、身份不符、无效元数据、空源集、写入失败、备份/切换失败、落盘 JSON 被改坏、无内联入口、首次构建切换失败、恢复失败、清理失败及输出路径覆盖。普通失败验证旧输出摘要不变；双重恢复失败验证保留备份摘要和报告位置；清理失败验证成功输出和警告。既有正式 HTML 24 项和源/运行时 38 项均通过。
- `pnpm exec eslint scripts/build.ts scripts/build-service.ts tests/build.test.ts` 通过；`pnpm typecheck:runtime` 通过。构建脚本按现有基础编译选项执行 `pnpm exec tsc --noEmit --target ES2022 --module ESNext --moduleResolution bundler --esModuleInterop --skipLibCheck --resolveJsonModule scripts/build.ts scripts/build-service.ts` 通过；该项不是全仓 strict 类型检查。
- `pnpm build` 成功。独立 Node 断言核对 4 HTML、4 单源 JSON、all.json 的精确身份、字段与 URL，预期直接来自源字段及已确认默认值，不调用构建器的索引映射。加载默认 dist 中四源实际内联 JS，真实 App 安装器和桥接连接 callHandler 替身，四源均在函数安装后通知 CookieJar，帮助可调用；fqsk info 使用已有 fixture 返回已知书名并经过真实 HTTP 桥接。
- 内存 esbuild 复建与最终 HTML 的脚本一致；metafile 无 Node、scripts、tests、node_modules 输入或外部 import。最终字节如下，JS 按 esbuild outputFiles.text 计算，不包含 HTML 包裹空白；HTML 大小与 runtime-core 修复后记录一致，不宣称加载性能提升。
- `npx --offline -y @oevery/rsp@4.0.0 check --json`：0 errors、0 warnings；`git diff --check` 通过。原有源/运行时实现、README、docs、fixtures、依赖和锁文件相对本轮起点未变；只更新构建、故障测试和相应知识/工作记录。暂存区为空，HEAD 未变。

| 源 | HTML bytes | JS bytes |
| --- | ---: | ---: |
| 69xku | 15513 | 15245 |
| alicesw | 17660 | 17382 |
| fqsk | 17546 | 17271 |
| po18x | 18001 | 17722 |

扩展测试初跑为 20 通过/1 失败：恢复路径断言使用 /var，而服务报告 /private/var 的实际路径；已按 realpath 修正测试。定向 lint 首次因测试标题以 JSON 开头失败，调整标题后通过。独立产物核对首次因临时命令的正则转义错误在解析前失败，改用标签分割后完整执行通过；这些失败不作为产品缺陷或验收通过证据。

### Review corrections — 2026-10-25
- P1 实际源路径覆盖：accepted。原输出已解析 realpath，输入仍用逻辑路径，隔离探针确认链接到仓库外的 sources 可被 --outdir 成功替换并删除源文件。修复后对受保护目录、配置和已发现源文件均解析真实路径，检查输出与输入的双向重叠；覆盖外部源目录本身、父目录、子目录和单个外部链接源文件，均非零退出且源/旧输出摘要不变。
- P2 空脚本通过：accepted。原校验仅检查标签，空脚本仍成功替换旧产物。修复后把各源真实编译结果带入落盘校验；空、截断、HTML 转义和注释中的脚本均拒绝发布，并验证旧输出摘要不变。
- P2 元数据模块缓存：accepted。原动态 import 在同进程复用旧定义，与 esbuild 新读源码产生不一致。修复后一次调用使用一个新的 tsx namespace，同范围读取配置、源及传递依赖并注销加载器。回归在同一 Node 进程先构建，再同时修改源 URL、依赖名称和默认分组，验证 JSON、返回元数据及真实 HTML search 入口均更新；再把 ID 改错，确认重新拒绝并保留旧 HTML/JSON。
- 修复前仅选择新增反例执行：9 失败、23 因过滤未执行。失败分别是错误成功发布、旧名称未更新和路径保护漏过，不是夹具或环境错误。修复后全量 `pnpm test` 为 7 文件、94 通过、0 跳过。随后把路径回归夹具强化为仓库外独立目录，`pnpm exec vitest run tests/build.test.ts` 再次 32/32 通过，其余 62 项复用本轮全量结果。
- `pnpm exec eslint scripts/build-service.ts tests/build.test.ts` 最终通过；首次因类型导入顺序和夹具字符串引号产生 2 个风格错误，已定向修正。`pnpm typecheck:runtime` 与前述同命令构建脚本基础类型检查通过；仍不代表全仓 strict 检查。
- `pnpm build` 成功。再次独立核对默认 dist 的 4 HTML、4 单源 JSON 和 all.json 的身份、字段及 URL；加载四源最终 HTML 验证初始化/帮助及原生 CookieJar 调用，fqsk info 经真实桥接和既有 fixture 返回已知书名。内存 esbuild 输出与 HTML 脚本一致，metafile 无 Node、scripts、tests、node_modules 输入或外部 import。各源 HTML/JS 字节与上表一致。
- 当前候选仍基于 HEAD `71077dd3e36622852cacad6583893bb1177f5506` 的未提交工作区；按上文相同方法计算的 18 文件构建输入 SHA-256 为 `c1c8c7786e9943b34fa0765efc305504fc64f8fd096b53bdfdea08459a7771e4`。本轮只更改构建服务、构建回归、design 与本记录；不引入新依赖，不修改源解析或 App 适配。本节是修复与自检结果，未据此宣称新的只读复审 clean。
- 固定版本 RSP check 为 0 errors、0 warnings，git diff --check 通过。最终范围核对确认仅上述四个文件变化，无新增文件、依赖变化、残留构建目录、暂存或提交。范围核对初次因把前一阶段已删除的跟踪模板误算为新增而失败；统一按现存文件比较后通过，未发现额外工作区变更。

### Re-review — 2026-10-25
- 固定范围为 scripts/build-service.ts、scripts/build.ts、tests/build.test.ts 与相关设计/验收记录，重点复审上述三项修复及其影响。构建输入指纹仍为 `c1c8c7786e9943b34fa0765efc305504fc64f8fd096b53bdfdea08459a7771e4`，复用适用的 94 项全量测试、最终 32 项构建测试、类型/lint、正式构建和公开入口证据，没有以角色变化为由重复整套验证。
- 生产链核对为 scripts/build.ts → buildSources → 输入真实路径检查 / 独立元数据加载 / 编译与候选校验 → 输出切换；失败通过命令入口的非零退出传达。源逻辑与 App 适配未因本次修复改写，现有依赖和固定模板边界合理。
- 新执行的隔离反事实检查：只在临时副本撤回输入真实路径归一化，4 项链接路径回归失败；撤回完整 bundle 校验，4 项空/截断/转义/注释回归失败；恢复默认动态 import 缓存，1 项同进程更新回归以 before/after 不符失败。确认测试能捕捉对应原缺陷，且失败来自实际命令/服务行为。所有临时副本已清理。
- 结论：三项修复在所选范围内闭环，未发现新增可行动问题，code/document 判断为 clean。此结论是本次主会话的只读复审，不声明来自另一独立 worker；不扩大为 Group、真实站点或 App 实机验收。

### Limits
构建与本地 HTML 验收不是部署成功、在线源验证或真实 App 验收。fqsk 仍缺真实动态正文后续响应，相关 Group 条件保持未完成。JSON 发布元数据明确排除 testSeeds；HTML 沿用所选运行时的完整源定义，仍含种子字面量，本次不宣称开发元数据已从 JS 剔除。恢复所需的文件系统操作本身失败时需按报告位置人工恢复；并发构建、断电恢复、跨文件系统事务不在保证范围。构建器兼容迁移前后契约只在过渡期存在，不延伸为任意插件支持。

## Blockers
None
