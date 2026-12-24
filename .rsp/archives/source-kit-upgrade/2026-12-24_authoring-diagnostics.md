---
kind: "feature"
---

# Change: source-kit-upgrade/authoring-diagnostics

## Proposal
- Outcome: 通过离线命令观察 HTML、正文和真实回放的开销，让作者从样本定位问题。

## Spec
### ADDED
- Requirement: 开发工具提供 html query、html content --explain 和可选 profile，复用运行时解析器与现有报告。默认输出保持安全摘要。

### Acceptance
#### Scenario: 离线定位正文缺失
- GIVEN 已有本地页面或书源场景
- WHEN 查询选择器、解释提取或观察回放
- THEN 能区分未命中、被过滤和失败页，能核对请求、解析、状态与时间统计

## Design
- 本地 HTML 命令默认输出摘要，`--details` 增加匹配内容，`--explain` 提供正文过滤计数。`--profile` 按 Node 执行实例收集数值，复用相同的请求、解析与回放入口，宿主无高精度时钟时仍能运行。
- 纯文本只依赖校验能力，统计随操作注入。选择器与排除参数分别诊断。Node 程序化执行可显式提供 Cache，回放使用场景自己的初始值。

## Tasks
- [x] 提供离线 HTML 查询、正文预览及按需性能统计
- [x] 让统计按需绑定，统一嵌套排除计数，保留参数诊断和非回放缓存注入
- [x] 同步作者手册、例子、规范和模型，核对默认输出

## Verify
### Required
- [x] CLI 测试和真实 fixture 验证诊断、profile、缓存隔离、退出码及默认报告兼容
- [x] 核对手册与公开入口，复查诊断信息范围

## Blockers
None
