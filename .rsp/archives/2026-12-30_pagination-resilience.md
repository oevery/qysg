---
kind: "fix"
summary: "控制重复分页并保留可安全展示的失败原因"
---

# Change: pagination-resilience

## Proposal

在浏览页、通用列表、评论与回复中处理站点持续返回重复页及加载失败。保留用户已加载的内容和再次尝试的入口。范围限于公共分页和错误反馈。

## Spec

### MODIFIED

- Requirement: [分页与列表](../specs/ui.md)允许单页重叠，连续两次追加没有新增键且上游仍声明后续页时停止并提示。加载结果可声明页数上限。刷新成功后重新计数。
- Requirement: 请求、登录、解析和超时失败提供安全提示，保留失败页、已加载条目和总数。同页重试和刷新沿用现有入口。

### Acceptance

#### Scenario: 站点重复末页
- GIVEN 已加载第一页
- WHEN 连续两次追加仅返回已有条目且仍声称可翻页
- THEN 保留列表并提示停止原因，后续追加不再派发，刷新成功后可重新翻页。

#### Scenario: 请求失败
- GIVEN 列表已有内容
- WHEN 追加失败再重试
- THEN 提示原因并保留条目，重试同一页，成功后清除诊断，原始错误和地址不出现在界面。

## Design

公共分页器按去重前后的键数判断进展，统一维护页码、总数和失败状态。组件复用同一诊断和提示，评论回复沿用已有的展开与合并逻辑。

## Tasks

- [x] 处理重复页、可选页数限制、失败与恢复。
- [x] 同步浏览、通用列表和评论回复的诊断展示，补齐回归和说明。

## Verify

### Required

- Automated:
  - [x] UI 针对性回归覆盖去重、停止与重试。
  - [x] `pnpm check`、专用目录 `pnpm build` 和 `rsp doctor`。
  - [x] 隔离运行 SDK 的 tsdown 构建，核对五个入口的 JS 和类型声明。
- Review:
  - [x] 对照 `2a306ce` 联合执行 RSP Review，并复核修正涉及的代码与回归。

### Conclusions

- 组件回归使用本地模拟环境。

## Blockers

None
