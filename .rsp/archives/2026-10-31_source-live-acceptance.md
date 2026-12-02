---
kind: feature
summary: 三源五操作实录与 fqsk 双章进入默认真实回归，独立事实不由解析器生成。
---

# Change: source-live-acceptance

## Proposal
将真实取证与独立预期推广到 69xku、po18x、alicesw，并把三源五操作和 fqsk 两个真实正文纳入默认源测试、正式 HTML 和 verify，避免定向采样通过但日常回归未覆盖。

## Spec
### ADDED
- Requirement: 三源每源一本公开书的 search/info/chapter/content/find 具备真实请求/响应、输入、独立页面观察和摘要；浏览器/App 请求差异、转换及未知字段明示，不从源输出反推预期。
- Requirement: 正文预期在源执行前固定，只支持真实材料证明的规范化规则；未知规则或缺材料 incomplete，错误预期 failed。非正文独立核对书名/地址、全部有序目录标题/链接与连续索引，不套用正文协议。
- Requirement: PO18 完整分页链才称目录通过；部分页、预算或认证受阻保持未完成，不能伪装无下一页。站点失败与解析失败分别记录，旧 fixture 不填补新采样缺口。
- Requirement: 正式 fixture 保留响应字节、文件编码、来源、已知时间及观察关联，去掉凭据和无关遥测；旧材料、原失败及必要合成反例不覆盖，缺必需样本失败而非减少用例。
- Requirement: Node 和实际构建 HTML 使用同一场景、分别核对独立事实，保留唯一执行器和 App 协议；默认产物不覆盖，离线结果不自动升级为原生网络、认证或设备通过。

## Design
69xku 从已确认脚本格式提取 Base64 UTF-8 数据并严格解码，不执行脚本；POST 搜索与实际表单对齐。固定 trim-lines-preserve-whitespace 保留词间空格和同名协议文本，不把 fqsk 去标记规则套给其他源。

[recorded.ts](../../sources/tests/sources/recorded.ts) 维护显式场景和独立事实，源测试与正式 HTML 仅在 HTTP/原生等外部边界替身上回放；不新增生产断言 DSL。当前规则归 [design](../specs/design.md)，样本流程归 [fixture 指南](../../docs/guides/fixtures.md)。

## Tasks
- [x] 完成三源五操作真实取证、正文独立预期及材料揭示的解析修复。
- [x] 将已有材料脱敏冻结，接入四源默认源/App 回归和 verify。
- [x] 补齐全目录标题断言与来源审计说明，完成回归及复审。

## Verify
### Required
- [x] 三源实际请求、关键字段和正文分别经 Node/正式 HTML 核对；PO18 GBK 搜索、9 页完整目录与正文均通过。
- [x] 正式响应与原材料字节一致，正文预期不随修复改写，来源/审计/未知时间准确；默认源/App/verify 消费同一正式场景。
- [x] 错误链接、目录截断、非首章标题变异及隐藏正文污染均被两端拒绝；旧历史/合成故障回归保留，必要检查无跳过。
- [x] 双类型、lint、全量测试、隔离构建、产物核对和固定范围复审通过，最终组合与人工确认见 [Group](source-devloop/2026-10-31_brief.md#验收依据)。

### 默认真实回归
正式回归共 17 场景；正文使用同场景的独立 .expected.json，非正文使用 live.observations.json。三源各五操作，fqsk 仅两个真实正文，其余历史操作不升级为 recorded。

| 源 | 真实目录 | 正文独立预期 |
| --- | --- | --- |
| 69xku | 1 页、563 章 | 40 段、1663 规范化字符 |
| po18x | 9 页、178 章 | 1 段、3112 规范化字符 |
| alicesw | 1 页、92 章 | 469 段、16677 规范化字符 |
| fqsk | 本次未新增其他操作实录 | 两章分别 22 段/4314 字符、18 段/3145 字符 |

目录曾只断言首章标题，非首章退化可漏过；现在比较全量标题、链接、顺序及索引，篡改第二章或末章时 Node/HTML 均失败。alicesw 搜索观察曾把界面序号算入书名，经独立 DOM 审计修正；最终搜索预期形成于首次验收失败后，不能统称源执行前固定，审计时间仍未知。原观察、失败与审计关联留在正式 observations，不用解析结果证明修正。

### Limits
每源一本公开书不保证其他书籍、账号/验证码、限流或长期在线状态；没有主动制造 69xku 限流。默认整源通过不代表所有非正文场景满足正文 --require-evidence。历史 verify 的 live/device=not-run 保持原意，用户实际验收确认不被补写为 Agent 设备执行记录。

## Blockers
None
