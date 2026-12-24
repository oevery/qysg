---
kind: "refactor"
---

# Change: source-kit-upgrade/content-extraction

## Proposal
- Outcome: 让 HTML、动态片段与纯文本共用正文处理能力，减少复制和重复扫描。

## Spec
### ADDED
- Requirement: 运行时提供 extractContent、requireContent、readContent 和 readTextContent。可控制启发式过滤，保留 sanitize、图片协议和 content.text，区分缺容器、空内容、过滤后空和提示页。

### Acceptance
#### Scenario: 干扰节点与合法叙述
- GIVEN 正文包含隐藏字、自然语言网址、图文混排和多层块
- WHEN 调用正文入口或先提取再校验
- THEN 站点能决定过滤强度和回退，排版和图片安全边界可验证，原文可复查

#### Scenario: 隐藏标题与容器外祖先
- GIVEN 正文来自入口页或独立解码片段，容器内有提示或干扰字，选择器可能依赖容器外祖先
- WHEN 在浏览器和 Node 中提取，切换图片回调
- THEN 排除范围遵循旧版独立容器语义，提示识别与提取共享容器内的排除结果，保留页面级提示

## Design
- 先确定正文范围和排除节点，再遍历排版、判断提示。简单选择器列表和带引号的属性值直接跳过匹配节点，依赖独立容器语义的选择器和图片回调复用隔离副本。诊断按选择器匹配数统计。
- 站点负责动态片段的去前缀与回退，SDK 负责通用过滤、校验和图片协议。

## Tasks
- [x] 统一入口页与独立正文的标题判断，复用排除结果和诊断计数，保留原页与图片回调隔离
- [x] 保留 HTML 和纯文本的分段、图片及失败契约

## Verify
### Required
- [x] 解析及四源回归覆盖隐藏提示、页面提示、69xku 解码片段、嵌套排除、分段、图片和动态回退
- [x] 常规排除、逗号分隔列表和常见样式属性选择器零深拷贝，浏览器组合选择器遵循独立容器语义

## Blockers
None
