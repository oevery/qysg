---
kind: feature
summary: 非交互生成、结构化诊断与复用既有服务的验证入口。
---

# Change: source-devloop/authoring-cli

## Proposal
提供无需问答的生成/预览、导入、执行、回放、录制和验证命令，让维护者或命令型 AI 根据报告完成新源与修复任务，不复制桥接、请求或测试实现。

## Spec
### MODIFIED
- Requirement: 纯生成与写入分开，预览与创建共用骨架；GET/POST×发现/登录八种组合及合法转义字符串可编译、引用完整且能力一致，已有/大小写冲突文件不覆盖。
### ADDED
- Requirement: 完整参数命令不等待 stdin；旧 new/record/build/test 保留薄入口，所有入口调用同一服务。初始导入不要求源或解析器完成，外部取证仍按任务授权。
- Requirement: stdout 只有版本化 JSON，人类日志到 stderr；源/操作、状态、原因、字段/请求定位、通过/失败/跳过和候选路径明确。默认不倾倒正文或凭据，细节按需读取。
- Requirement: 必要检查缺失、空测试、pending/todo、失败或不支持均不能汇总为 passed；非成功非零退出，预算/取消透传，SIGINT 非成功并清理资源。
- Requirement: verify 组合现有类型、源测试、操作回放、隔离构建及实际 HTML 检查，不另建执行器或测试框架。未完成解析/登录明确 implementation.todo，不以空结果冒充实现。
- Requirement: 新源/修复任务用预先确认的独立预期和同一冻结输入验收；报告操作步骤与额外代码，未实测不宣称 AI 成功率、轮次或耗时改善。

## Design
Node parseArgs 编排 help/new/import/run/replay/record/verify；generateTemplate 生成唯一骨架，writeSource 校验后以 wx 独占创建。运行、录制、导入和构建沿用现有服务。

verify 顺序运行本地两套 tsc、目标 Vitest、选定场景和临时构建，再从真实 HTML 核对装配/请求/序列化，源测试负责独立语义。外部工具各限 30 秒；App 异步等待复用运行预算，标准计时器绑定本次 happy-dom 并随 DOM 关闭清理。现行用法归 [示例开发流程](../../../sources/README.md#维护示例)，后续生成器演进归 source-authoring。

## Tasks
- [x] 交付非交互生成/预览、结构化反馈及一致退出语义。
- [x] 复用既有服务接通全流程验证、预算和取消。
- [x] 完成八种生成配置与隔离新源/修复任务，写回开发指南。

## Verify
### Required
- [x] 关闭 stdin 的真实命令覆盖八种配置、字符串、预览无写入、独占创建及非法/冲突选项；生成代码实际编译并执行。
- [x] 缺源测试/场景、空测试、pending/todo 不能通过；外部工具和 App 等待的截止/SIGINT 无残留，默认 dist 不变。
- [x] 外部页面导入→TODO 候选→实现→同一场景验证可完成；编码错误与选择器失配分别定位到请求和必需字段，错误独立预期能阻止通过。
- [x] 双类型、lint、四源验证/构建及组合回归通过，结果统一见 [Group](2026-10-31_brief.md#验收依据)。

### 关键验收证据
verify 曾漏计 it.todo，亦曾因 VM 缺标准计时器误拒合法操作。回归现要求一项 passed 加一项 todo 汇总 incomplete/退出 1，并验证成功、截止和 SIGINT 后 timer/interval 清理；移除 DOM close 的隔离副本仍会因取消后不退出而失败。

[命令回归](../../../sources/tests/node/authoring-cli.test.ts) 同时验证预览/写入一致、实际请求、TODO 与覆盖保护。隔离新源/修复使用显式合成输入，流程无需另写桥接或请求 mock；这证明命令可用，不证明真实新站点开发或 AI 效率收益。

## Blockers
None
