---
kind: "refactor"
---

# Change: optimize-source-artifacts

## Proposal
- Outcome: 缩小自包含书源和导入首页，保持轻悦协议与离线交互。
- Why: 公共样式、复制逻辑和字符串中的浏览器脚本绕过生产压缩，模板与索引保留排版空白。
- Scope: Vite 生产编译、导入模板、书源 JSON、会话及 AliceSW 正文脚本、回归和体积对比。
- Non-goals: 新依赖、公开脚本 API、SVG 改写、开发模式和 npm 模块压缩。

## Spec
### MODIFIED
- Requirement: 按现有构建与输出契约交付紧凑 HTML 和 JSON，主源入口、离线导航、复制回退与 WebView 同步返回行为稳定。

### Acceptance
#### Scenario: 离线导入
- GIVEN 普通书源与包含 Preact 页面的书源
- WHEN 完整构建并打开首页或单源 HTML
- THEN 公共资源压缩内联，单源保留唯一无属性主脚本，文件导航和复制降级可用，紧凑索引解析等价。

#### Scenario: 独立 WebView 执行
- GIVEN 编译后的会话请求与 AliceSW 阅读操作
- WHEN 在独立上下文执行传给 WebView 的脚本
- THEN GET 和 POST 均显式使用同步 XHR，保留回放标记、同源校验和请求参数。正文仅包含目标章节的可见内容，排除样式表隐藏的干扰文本。

## Design
- Approach: 共用 Vite 生产参数，公共 CSS 和 JS 每次构建一次，EJS 清理模板空白，JSON 紧凑序列化。
- Boundaries: 浏览器脚本通过独立函数与 JSON 参数生成，产物测试覆盖压缩器和运行环境之间的边界。保持产物原子切换。
- Constraints: 基于 05d27b3 同口径重建，逐文件比较原始字节和 Gzip。

## Tasks
- [x] 统一编译策略并压缩公共资源、模板及索引
- [x] 将会话和正文脚本改为可独立执行的函数
- [x] 补齐产物回归、更新构建契约并对比体积
- [x] 校验会话同步请求与正文计算样式，用公共资源体积和行为验证替代换行断言

## Verify
### Required
- Automated:
  - [x] 全量测试、两项类型检查及 lint
  - [x] 四源构建、JSON 等价、体积对比及打包消费
  - [x] Chrome 回归、AliceSW 与 UIProbe 离线验证
  - [x] 临时副本中省略 XHR 第三个参数或传 true 均触发 GET 和 POST 回归失败，跳过计算样式触发正文干扰文本断言
### Optional
- Manual or environment:
  - [ ] 轻悦实机导入与登录会话验证

### Conclusions
- 对照 05d27b3 重建的 10 个 dist 文件合计从 304,513 B 降到 294,467 B，逐文件 Gzip 9 级压缩合计从 105,630 B 降到 103,700 B。五份 JSON 解析等价。
- 独立 V5 探测包从 141,755 B 降到 141,131 B。Chrome 对照首页和 AliceSW 导入页，375px 深色与 1024px 浅色下的布局、背景和手动复制回退一致。

## Blockers
- none
