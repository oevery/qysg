---
kind: feature
summary: 离线证据导入、保护性冻结及两端独立正文核对。
---

# Change: source-fixture-evidence

## Proposal
接收维护者或 Agent 使用已有工具取得的材料，统一导入候选、补齐证据、冻结 fixture 和核对独立预期。材料准备不依赖解析器，真实请求链、离线语义与人工设备验收分别判断。

## Spec
### ADDED
- Requirement: 支持完整/部分材料及尚不存在的源；逐项区分原始响应、DOM、转换、合成和未知来源，保留实际已知元数据。未捕获的请求不从访问历史补造，摘要只证明关联和完整性。
- Requirement: 部分材料可成为 candidate，已有文件丢失、路径/符号链接越界、摘要错误或内外来源冲突仍失败；不得把 historical/synthetic/unknown 静默升级为 recorded。
- Requirement: 冻结显式执行，预览不写盘，资料齐全后独占创建；同名/大小写冲突拒绝，失败保护旧文件，半成品不被默认发现。旧 HTML 导入、场景格式和发现方式保持兼容。
- Requirement: 独立预期绑定输入摘要、观察方法及规范化规则，不从被测源生成或更新；首期核对正文摘要/长度/段数，非正文由源测试保障。Node 与正式 HTML 分别核对，而非只比较两端一致。
- Requirement: 默认 verify 保留本地检查语义并报告证据缺口；--require-evidence 对所有选中场景要求完整真实交换和可核对预期，缺项/不支持为 incomplete，资料损坏或语义不符为 failed，退出非零。
- Requirement: 登录/验证码可人工交接，材料与凭据分离；记录认证前提不等于支持登录或恢复会话，默认 passed 不等于在线/设备通过。

## Design
evidence v1 清单沿 sample.json 关联材料、场景与预期，使用受控相对路径、真实路径和 SHA-256 校验。source fixture 在同文件系统临时目录完成文件后以独占硬链接发布，scenario 最后可见，故障清理本次创建项。

response.fileEncoding 表示磁盘编码，缺省 UTF-8；原始 GBK 冻结保留字节和标记，录制解码文本则明确写回 UTF-8。服务归 src/node/evidence.ts，复用 samples/run/build；稳定格式与操作流程归 [design](../specs/design.md#样本与证据) 和 [fixture 指南](../../docs/guides/fixtures.md)，不内置浏览器或通用断言 DSL。

## Tasks
- [x] 交付完整/部分证据导入、来源与完整性校验及独占冻结。
- [x] 接通 Node/正式 HTML 独立预期、逐场景报告和严格证据退出语义。
- [x] 完成公开章真实试用、文件编码/凭据保护及行为级测试维护，写回流程与边界。

## Verify
### Required
- [x] 无源、部分/混合/未知材料可离线导入；路径、摘要、来源冲突和已取得材料损坏被拒绝，预览/冲突/写入故障不污染默认 fixture。
- [x] 正确正文通过，错误预期、错误输入与正文污染在 Node/HTML 分别失败；严格模式对历史或缺项场景 incomplete，不暗中排除场景。
- [x] 原始 GBK 字节冻结与回放、重新录制 UTF-8、已知凭据头过滤及正常头保留均通过真实落盘/CLI 回归；必要检查无跳过。
- [x] 公开章导入、补齐、冻结、回放和严格 verify 通过；双类型、lint、构建、回归及固定范围复审通过，组合证据见 [Group](source-devloop/2026-10-31_brief.md#验收依据)。

### 关键验收证据
错误独立预期曾被 verify 忽略；回归现要求 Node 与正式 HTML 各自拒绝，移除任一核对都会失败。另以真实 CLI 保护三条边界：来源不被外层声明升级、缺后续响应不妨碍候选保存、GBK 文件不被误作 UTF-8。实现入口和反例见 [evidence 测试](../../sources/tests/node/evidence.test.ts)。

fqsk read-462751.html 在首次源执行前由 AX/DOM 与独立 HTMLParser 固定为 18 段、3145 字符，导入至严格 verify 全通过；Chrome HAR 和可选 Playwright MCP 对同章取数不计为两个章节。该章现已进入 [正式默认回归](2026-10-31_source-live-acceptance.md#默认真实回归)。

测试通过公开 content 操作注入合成污染，不再按缩进替换私有循环；格式等价改动不会破坏故障注入，原隐藏字符回归继续保留。

### Limits
摘要不认证来源真实性，已知凭据头过滤不保证识别正文秘密。硬链接冻结不保证跨文件事务、并发或断电恢复，不支持硬链接时按 I/O 失败处理；可选 MCP 取数成功不证明宿主工具注册、认证恢复或设备验收，人工确认见 Group。

## Blockers
None
