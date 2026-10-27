---
kind: refactor
summary: '源码按 core、app、node、sources 归位，使用唯一 #src/* 映射并验证命令、产物和依赖边界。'
---

# Change: source-devloop/source-layout

后续演进：本文保留目录迁移及补修候选的证据；旧源/生成器接口和录制能力随后已在 [operation-replay](operation-replay.md) 迁移。当前组合实现与验证由该 Change 拥有，不将这里的旧兼容模块、103 项测试或旧指纹作为之后候选的当前事实。

## Proposal
按用户已确认方案整理源码与模板，使目录直接表达执行环境和职责。范围为路径迁移、必要的职责拆分、唯一内部映射、薄命令、测试归类和相关导航；不改变源 ID、App 协议或 dist 产物结构，不实施回放/源业务迁移、不提交、不归档。

## Spec
### MODIFIED
- Requirement: 源码归 src/core、src/app、src/node、src/sources，构建模板归 src/node/templates；scripts 仅处理命令入口。测试按职责归类，tests/fixtures 保留原字节。
- Requirement: 跨目录使用 package.json 的唯一 #src/* 映射，模块内相对路径；不另配 paths/resolve.alias，不新增聚合 index.ts 或兼容转发目录。
- Requirement: 核心不依赖 App、Node 工具和 Node 内建模块；HTTP 契约和纯解析归 core，App 接线/全局页面服务归 app。源不能直接导入原生桥接或 Node 工具。旧三源及尚未改版的生成器只使用明确的 app/legacy 页面服务例外，移除仍归 operation-replay/authoring-cli，不在目录迁移中偷偷改源协议。
- Requirement: 保留 pnpm build/new/record 的命令入口与原有语义；新路径下构建、元数据读取、生成与 fixture 定位正确，输出保护覆盖整个 src 和实际链接输入；生成/录制在临时目录替代外部边界验证，不访问真实站点。

### Acceptance
#### Scenario: 单一映射与兼容产物
- GIVEN 已有四源和冻结 fixture。
- WHEN 类型检查、tsx 元数据加载、Vitest 和 esbuild 使用迁移后的布局。
- THEN 所有既有回归通过，四源 HTML、单源 JSON 与合集身份/URL 不变，App 入口可调用，产物无未解析内部别名及 Node 工具依赖。

#### Scenario: 命令与边界
- GIVEN 隔离小仓库、必要文件/网络替身及违规导入样例。
- WHEN 构建、生成、录制和 ESLint 边界检查执行。
- THEN 新源写入 src/sources，模板与 fixture 路径正确，src 不会被 --outdir 覆盖，非法跨层导入被拒绝；在线站点与原生设备不因此被视为验收通过。

## Design
core/source.ts、runtime.ts、http.ts、html.ts、parsing.ts、encoding.ts 拥有共享契约和实现；app/install.ts、bridge.ts、legacy.ts 拥有 App 装配与旧全局页面入口。node/build.ts、new.ts、record.ts 为可复用服务，node/paths.ts 集中实际项目路径，templates/html.ejs 随构建工具归位。保留唯一旧 App 接线，不创建空的未来回放目录或框架。

本 Change 是现有 Group 内可独立验收的结构迁移；消费当前已实施候选，不伪造或解除其他 Change 的归档依赖。原两个 Change 的验收记录保留为历史候选，迁移后组合证据由本 Change 拥有。当前设计与导航按实际结果更新。

## Tasks
- [x] 迁移源码、模板和测试，拆出纯 HTTP/解析职责与临时 App 页面兼容模块。
- [x] 统一内部导入，收薄三个命令入口并修正路径、生成模板及输出保护。
- [x] 加入分层导入约束，以实际工具链和必要命令回归验收。
- [x] 更新项目指令、设计、导航和本 Change 证据，保留未实施功能与外部验收缺口。
- [x] 补齐嵌套源码目录及编译依赖单文件链接的真实路径保护，避免 --outdir 替换核心源码。

## Verify
### Required
- [x] 全量测试、runtime strict 检查、Node 工具类型检查和变更 TS/JS 定向 ESLint；报告实际数量与遗漏。
- [x] 正式构建后独立核对四源 HTML/JSON、真实 App 入口与 bundle 输入，比较原候选的源身份及索引字段。
- [x] 真实构建故障测试和隔离生成/录制入口检查；验证新 src 的输出保护及实际链接输入保护，原 fixtures 不变。
- [x] ESLint 违规导入探针、单一映射与无聚合入口检查，固定版本 RSP check 和 git diff --check。

### Results — initial layout (2026-10-25)
- 本地首版候选基于 HEAD `71077dd3e36622852cacad6583893bb1177f5506` 及既有未提交工作，不提交、不归档。该候选实现输入指纹为 `642113fb715fc63afa89d9669f1b76ba60a6fad260027cd564865886c4914a3e`：对 src、scripts、tests 下文件及 package.json、pnpm-lock.yaml、三份 tsconfig、qysg.config.ts、eslint.config.js、vitest.config.ts 共 60 文件按路径排序，以路径、NUL、字节、NUL 依次计算 SHA-256。文档不计入实现指纹。原两个 Change 的历史候选与复审结论不冒充此候选的独立审查。当前候选以后续补充结果为准。
- 环境 Node.js `24.22.0`、pnpm `11.4.0`。`pnpm test` 最终 8 文件、99 通过、0 跳过；其中真实进程构建故障回归 33 项，隔离命令回归 4 项。首轮全量为 94 通过、1 失败：迁移夹具误写成 src/src/labels.ts，修正后同进程重建回归和全量通过，未放宽断言。
- `pnpm typecheck:runtime`、`pnpm typecheck:tools` 与 `pnpm exec eslint src scripts tests qysg.config.ts eslint.config.js` 通过。初次定向 lint 的导入排序/空行及 Node 控制台适用范围已修正；随后全量 lint 发现 package.json 与 tsconfig.runtime.json 的 2 处键排序错误，已仅对这两文件修正，最终 `pnpm lint` 通过。runtime 使用 strict；tools 沿用非 strict，不宣称全仓类型检查。
- `tests/node/commands.test.ts` 在隔离仓库执行真实 scripts/new.ts、build.ts、record.ts。GET/POST 各生成一个可构建的源，经 HTML 的 search 入口验证原生请求参数、text 调试回调且无错误 log，避免把被 catch 吞掉的 parsePage 缺失误判为空结果成功；同时覆盖有/无发现与登录、重复源不覆盖、非法/缺失 ID、服务导入不创建交互/网络 I/O。录制仅替代 fetch，验证五类种子请求及 tests/fixtures 写入，不访问真实站点。
- `pnpm build` 成功生成四源 HTML、四个单源 JSON 和 all.json。与迁移前冻结 dist 的五份 JSON 解析值逐字段相同。另用实际 dist HTML、happy-dom 与真实桥接封装（仅替代 callHandler）核对四源公开入口、就绪/帮助及 fqsk 详情样本，均通过；此处独立于测试脚本的额外核对由实施者执行，不是独立人员 Review。
- 用相同入口与构建选项取得 esbuild metafile，重建 bundle 与实际 HTML 内联脚本一致；输入无 src/node、tests 或 node_modules，输出无外部 import、无未解析 #src。四源 HTML 字节分别为 15513、17660、17546、18001，与迁移前相同；按内联脚本 trim 后统计 JS 字节分别为 15244、17381、17270、17721，也与基线同口径相同。迁移导致模块声明排序和压缩标识符改变，bundle 并非逐字节一致；额外尝试逐 token 对齐时因数量不同而未通过，文本差异核实存在声明移动，该探针不作为行为等价证据，兼容性由回归与公开入口证据支持。
- ESLint API 临时探针 12 项通过：core 的跨层及 node:fs/fs/promises 导入、源直接导入桥接/Node 工具、App 导入 Node 工具、核心 window 全局被拒绝，合法 core/相对导入及临时 app/legacy 例外通过；探针只检查静态规则，未保留额外框架或文件。
- 与迁移前 hashes.json 对比，原 fixtures、docs/reference、docs/reviews 与锁文件共 26 文件字节未变；本次没有新增依赖。根 sources/utils/templates/types 目录已移除，无聚合 index.ts、兼容转发或第二套 paths/alias。现行导航、操作指令和设计写回 AGENTS.md、CONTEXT.md、README.md、guide.md 与 design；原 Change 的历史路径仅加迁移导航，不改写原验收证据。固定版本 `npx --offline -y @oevery/rsp@4.0.0 check --json` 通过（0 错误、0 警告），`git diff --check` 通过；暂存区为空，HEAD 未变。

### Follow-up correction (2026-10-26)
- 继续前核对得到同一首版输入指纹，没有以历史测试代替新发现的路径风险验证。P1：把 src/core 链接到仓库外合法 ESM 目录后，真实 scripts/build.ts --outdir 指向该真实目录仍以 0 退出，source.ts 被 HTML/JSON 替换。仅在临时副本复现；首次探针缺 ESM package 声明而停在元数据装载，补齐夹具后才观察到实际覆盖，不将首次装载失败作为保护有效证据。
- 修复保留轻量构建服务：前置保护列表增加 src/core、src/app、src/node 的真实目录；esbuild 生成 metafile 后，切换前对实际编译文件再次做双向重叠检查，覆盖目录内单文件链接和编译到的仓库外依赖。虚拟 app-entry.ts 不作为磁盘输入。复用同一 protectInputs 规则，不加文件扫描框架、插件或新依赖。
- 新增 4 项真实构建入口回归：外部核心目录本身/父目录/子目录，以及单个外部核心依赖所在目录。每项先确认正常构建成功，再核对危险输出被拒绝、输入和旧输出摘要未变。生产修复前 4 项均因错误成功而失败，33 项因定向过滤未执行；修复后定向 4 项通过，最终全量 `pnpm test` 为 8 文件、103 通过、0 跳过，其中构建回归 37 项。
- Node.js `24.22.1`、pnpm `11.4.0`。本轮重新执行 `pnpm typecheck:runtime`、`pnpm typecheck:tools`、`pnpm exec eslint src/node/build.ts tests/node/build.test.ts` 与 `pnpm lint`，均通过。只改构建服务、构建回归及相关规划/设计记录；原运行时、四源解析、模板、配置与依赖未变。
- 全量测试结束后正式 `pnpm build` 成功；四源 HTML 和五份 JSON 的文件集合正确，JSON 字节与补修前相同，四源内联 JS 逐字节相同。另从实际 dist 加载四源 HTML，经真实安装器/桥接及 callHandler 替身核对就绪、帮助和 fqsk 详情样本，通过。未访问真实站点或操作原生设备。
- 当前 60 文件按上文同口径计算的实现输入指纹为 `af63a8fb20e000c24ea6cdbf283171e859933ab88689e55313a75bc56932931f`。前一日临时 hashes.json 已不可用，本轮未重新完成该 26 文件的逐项历史快照对照；沿用当时保留证据，且本轮修复前整个实现输入指纹与首版一致。此限制不影响隔离回归和本轮产物对照，不将临时文件缺失记为通过。
- 固定版本 `npx --offline -y @oevery/rsp@4.0.0 check --json` 为 0 错误、0 警告；`git diff --check` 通过，HEAD 仍为上述基线、暂存区为空。本轮未归档或解除 operation-replay 的 requires，后续生命周期操作继续遵循明确授权。

### Historical review links — 2026-10-27
用户授权修复历史审查文档失效链接，验证后提交当前全部未提交修改，不推送、不归档。本次为已有运行时、开发闭环和真实 fixture 成果的本地集成检查点，不改变各 Change 的开放状态或旧 Group 的 6/7，不宣称 App 实机验收完成。

docs/reviews/qysg-2.2.1023.md 的六处旧代码链接固定到其声明的 b8e2f27f0ebf85ba604b24a1d98f06a0a5fbbf59，四个不同目标均经本地 Git 对象核对存在；新增历史措辞适用范围说明，并导航到当前 CONTEXT/design。移除新增说明并反向还原链接后，全文与修复前逐字节相同，原审查结论、数值和建议未改写；原始参考文件、失败/审计记录及正式 fixture 均保持不变。

提交前重新执行 pnpm test --maxWorkers=2：13 文件、228 通过、0 失败/跳过/todo；两套类型检查、pnpm lint 和文档定向 ESLint 通过。全仓 166 个本地文档链接/锚点及六处历史 Git 链接核对通过；未将本地 Git 对象存在冒充远程 HTTP 可达验证。RSP check 和手写文件差异检查通过。28 份原始 fixture/上游参考文件包含既有空白诊断，按保留字节约束不格式化，未把这部分声明为无空白问题。

本轮修改及提交前验证材料位于 /var/folders/mh/vh6mkhdd3t3b_j9nzfbhrc300000gn/T/qysg-submit-OUeT0C。提交范围为当前 150 个非忽略变动路径，包含此前 README、参考资料与完整迁移的新增/删除；不强制纳入默认 dist、原始 imports/recordings 或临时验证文件。相对本轮起点仅上述历史文档和本记录变化，代码/测试/依赖及默认 dist 内容/inode/mtime 未变；正常提交 hooks 与签名策略保留。

### Limits
旧三源、生成器和 recorder 的源操作协议仍是过渡实现；本次不修复已分配给 operation-replay 的编码、循环、录制保护等业务缺陷。真实 App、站点和 fqsk 实际动态后续响应仍缺验收；已有两个 Change 继续等待单独归档授权。

## Blockers
None
