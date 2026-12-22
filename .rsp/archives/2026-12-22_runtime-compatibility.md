---
kind: "fix"
summary: 兼容缺少原生文本编码器的书源环境，修复 UTF-8、Base64、GBK 表单与内置网页启动。
---

# Change: runtime-compatibility

## Proposal

在 macOS 轻悦时光 2.2.1213（294）实测的书源环境下，使编码、正文读取、搜索表单与内置网页启动可用。覆盖 source-kit、现有调用源和离线回放。网页表单及设置提交归 discovery/ui-settings。

## Spec

### MODIFIED

- Requirement: 按 design.md 的编码与 App 契约，在缺少 TextEncoder、TextDecoder 的书源上下文保留严格的 UTF-8 和标准 Base64 行为。维持同步字节接口及非法输入的错误语义。GBK 表单须按原请求字节发送或明确报错。准备阶段的编码失败只关联当前操作，避免误用上一请求编号。

### ADDED

- Requirement: 作者可通过 ctx.browser.startHtml 在前台打开内置 HTML，获得与 start 一致的返回内容。保持原有 URL 和半屏入口可用。

### Acceptance

#### Scenario: 受限环境下的书源操作

- GIVEN V8 确认书源脚本缺少编码构造器
- WHEN 运行中文表单搜索、读取编码正文及处理非法输入
- THEN 兼容环境与标准环境的有效内容及请求字节一致，非法输入不会被静默替换或发出错误请求。

#### Scenario: 打开内置页面

- GIVEN 作者提供含中文的 HTML 和标题
- WHEN 在书源动作中打开页面并确认返回
- THEN 网页展示原文并返回编辑后的 HTML，原生编码失败或返回非法 Base64 时停止启动并提供安全诊断。

## Design

复用共享编码模块，按宿主能力选择实现。书源操作和独立 WebView 分别验证。App 适配层对接原生 HTML 编码与前台浏览器。普通与会话请求共用准备逻辑，只有原生 GBK 表单需要异步等待。查询和表单在序列化时统一处理缺省值及重复键。网页启动与解码共用标准 Base64 格式校验。离线 App 回放覆盖缺失编码 API 的运行时，标准环境保留对照。

## Tasks

- [x] 实现严格 UTF-8、Base64 兼容并迁移现有直接调用。
- [x] 处理受限环境的 GBK 表单并验证实际请求字节。
- [x] 实现 startHtml 与真实桥接测试。
- [x] 更新回放环境、作者说明和运行环境契约。

## Verify

### Required

- [x] 两种环境回归覆盖有效与非法输入、中文与非 BMP 字符、现有正文及表单。
- [x] 全量测试、两套类型检查、相关 ESLint、四源独立构建和 69xku、alicesw、po18x 单源验证。
- [x] 在 Mac App 实测书源编码、GBK 表单和前台中文页面回传，记录平台和验证范围。
- [x] 回归覆盖连续请求的错误归属、非法 Base64 阻止打开、普通请求发出时序、会话表单字节及编码等待期间取消。

### Conclusions

- macOS 轻悦时光 2.2.1213（294）V8 在初始化、发现、按钮、搜索、详情、目录和正文中共享实例标记及源内缓存。书源侧缺少 TextEncoder、TextDecoder，独立网页和半屏均可处理中文 UTF-8。
- V8 环境探测 env8 的 JSON SHA-256 为 `bc2ca0f3a8a32d1c5a2612d21cbae2ea0d6dab6d9f9acb60143734a60a3a69ec`，HTML 为 `2e278a75e689e8d8d8143d884cb1e62e716edd64790bfb2b2cadfda97177aef4`。
- V9.1 用独立列表地址和缓存键验证 UTF-8、Base64、非法输入、长文本、GBK 表单、非法 GBK 拦截和中文网页确认回传。本机回显收到预期字节，非法请求未发出。该次 Mac 实测早于本次请求准备和 Base64 校验调整。新增边界由离线回归与模拟原生回调覆盖，未复测实机、iOS 和线上站点。

## Blockers

- none
