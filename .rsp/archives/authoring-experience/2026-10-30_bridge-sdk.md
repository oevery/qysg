---
kind: refactor
summary: 平台 SDK 使用体验
---

# Change: authoring-experience/bridge-sdk

## Proposal
bridge 的浏览器命名参数、统一原生调用错误及实际 Cache/Cookie/HTTP 消费者；保留既有便捷方法兼容约定。

## Spec
### MODIFIED
- Requirement: 原生参数顺序、序列化不变；新严格调用保留失败与根因，公开诊断不包含敏感参数；安装器使用严格服务，App 出口继续兼容兜底。

### Acceptance
#### Scenario: 真实消费者兼容
- GIVEN 四源 fixture 与真实 App 封装的原生边界替身。
- WHEN 消费迁移后的接口并执行正常与失败场景。
- THEN 保持已有输出与请求契约，并覆盖新增组合和失败语义。

## Design
原生 callHandler 为唯一外部边界；底层统一调用，浏览器参数对象复用现有 handler。兼容入口与严格服务明确区分，不改写 core 为 App SDK。

新增 AppBrowser 命名参数入口；所有既有原生调用统一经 callNative，原有桥接方法仍保留兼容返回。Cache/Cookie 通过 failure 选项明确严格模式，安装器采用严格模式；服务失败由 runtime 包装为带操作上下文的 transport 错误。未知原生返回结构不增加猜测校验。

## Tasks
- [x] 实现接口并迁移生产消费者。
- [x] 补充关键回归并更新 guide、CONTEXT 与设计 Spec。

## Verify
### Required
- [x] pnpm test、双类型检查、pnpm lint、pnpm build；核对四源 HTML/JSON。组合证据见 [Group Brief](2026-10-30_brief.md)。
- [x] 固定版本 RSP check 与 git diff --check。

### Result
- 新增 tests/app/sdk.test.ts 三项回归：浏览器原生参数、严格/兼容错误语义、真实安装器缓存写失败不返回登录成功。
- 首轮全量 230 项中 9 项失败：fqsk 直接 cause 断言仍期待原生异常，导致 8 项嵌套验证失败。更新为检查 BridgeError 及其原始 cause 后消除；未吞掉根因或降低场景数量。
- 上述严格失败回归针对通用服务消费者，不要求所有站点辅助缓存失败都否定登录。爱丽丝按用户确认保留源级降级：Cookie 读取失败返回登录页，辅助缓存失败不影响已确认登录；共享严格服务不放宽。修复与最终 255 项验证见 [source-authoring](2026-10-30_source-authoring.md#result)。

### Limits
不联网刷新 fixture；离线与原生替身不代表 App 实机验收。

## Blockers
None
