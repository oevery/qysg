---
kind: "feature"
---

# Change: ui-page-runtime

## Proposal
- Outcome: 统一公共 UI、独立页面运行时与书库模板，提供可导入的离线探测包。
- Why: 独立 WebView 无法访问主源闭包，重复手写查询、分页和主题导致体验分散。
- Scope: 公共库、构建入口、作者示例、预览和离线验证。
- Non-goals: 站点迁移、线上验证和发布。

## Spec
### ADDED
- Requirement: 在现有 App 能力边界内按需编译前台页面，支持组合、部分组合和独立搜索以及单独书库或搜索。保留原有设置、评论和普通书源入口。

### Acceptance
#### Scenario: 统一书库
- GIVEN 含独立页面模块的探测项目
- WHEN 读者应用筛选、翻页、搜索、重试并打开书籍
- THEN 只显示当前查询的去重结果，独立搜索返回原列表，原生接收正确书籍标识。

## Design
- Approach: 项目 pages 下同名入口单独编译，主源经 startHtml 打开。组件复用 Slot 和主题，运行时复用核心服务。
- Boundaries: 页面维护查询和草稿，作者实现数据加载，App 处理原生详情与入架。
- Affected areas: ui、app、node、playground。
- Constraints: 保留四个包入口，种子隔离和原子构建覆盖前台依赖。

## Tasks
- [x] 统一主题、交互组件与页面模板
- [x] 接入前台构建和原生服务
- [x] 交付离线探测包、预览、回归和作者说明

## Verify
### Required
- Automated:
  - [x] pnpm test、两项 typecheck、相关 ESLint — proves: 公共行为和类型契约
  - [x] pnpm build、库构建和独立项目 source verify uiprobe — proves: 普通源和内嵌页面均能生成
  - [x] Chrome 离线预览与独立 JSON 内嵌脚本核对 — proves: 切换、分页、重试和桥接边界
### Optional
- Manual or environment:
  - [ ] 用户在轻悦验收导入、主题、键盘、详情和书架

## Blockers
- none
