---
kind: "feature"
summary: "统一 HTTP 与 HTML 请求选项，支持可复用客户端和会话请求，完善并发录制与离线回放，迁移书源示例和生成模板。"
---

# Change: source-kit-http-replay

## Proposal

让四个书源在 App 与 Node 中按同一规则准备请求，录制结果可重复回放。沿用现有 transport 和站点阅读协议，控制作者接口与产物增量。

## Spec

### ADDED
- Requirement: 在现有设计契约上支持 JSON 请求体、会话附加请求选项与严格 Base64 字节解码。保留普通 POST、GBK 表单和旧场景语义。

- Requirement: 提供可调用的 `ctx.http` 与按操作创建的客户端，支持默认配置、URL 生成和同源会话。普通客户端可按次指定会话，绑定会话的客户端拒绝覆盖。已有方法继续使用同一执行链。

- Requirement: 页面和普通 HTTP 共用 GET、POST 请求选项，页面保留小写方法兼容和 DOM 调试能力。

### Acceptance
#### Scenario: 客户端与会话
- GIVEN 独立的 API 前缀、查询参数和请求头
- WHEN 生成地址或执行请求
- THEN 两者使用相同 URL，保留重复键、分页和原查询字节，按请求覆盖默认值并拒绝跨源继承。会话 POST 只发送一次，缺少身份时失败，离线场景可按记录回放。

#### Scenario: 并发与动态请求回放
- GIVEN 同一操作并发请求或声明动态 POST
- WHEN 响应逆序完成或录制经冻结后再次执行
- THEN 按发起顺序匹配，仅场景声明动态的 POST 忽略请求体，其余请求信息保持严格匹配。

#### Scenario: 会话和正文
- GIVEN 书源提供查询参数、附加头和会话
- WHEN GET 身份缺失或允许匿名回退
- THEN 保留查询与业务头，移除认证头。正文编码损坏时保留解析诊断。

## Design

沿用请求准备、运行时检查及原生桥接边界。客户端负责默认配置与地址组合，普通和会话请求共享参数编码和诊断。独立消费项目通过包入口、声明与配套 Skill 获取用法。复用现有编码器并对比实际产物，站点自行决定缓存与重试策略。

## Tasks

- [x] 第一阶段修正并发录制、动态匹配及冻结，验证回放。
- [x] 第二阶段统一 HTTP 和会话选项、编码与站点使用，精简缓存和测试。
- [x] 第三阶段核对并发诊断、正文 DOM、产物体积，更新作者文档与设计契约。
- [x] 第四阶段实现可调用 HTTP、客户端配置与会话 GET/POST，验证隔离及回放。
- [x] 第五阶段完善公开类型、TSDoc、随包手册和独立消费检查。
- [x] 第六阶段迁移 alicesw，核对四源产物与全量回归。
- [x] 复核客户端会话、WebView 地址一致性，精简公开类型、书源调用和作者示例。
- [x] 防止普通选项类型擦除会话，回放保留被书源捕获的首次请求不匹配。
- [x] 统一 HTML 和 HTTP 请求选项，迁移示例与生成器，验证大小写兼容和四源回放。

## Verify

### Required

- [x] 页面和 HTTP 请求选项、客户端类型推断、URL、会话与旧方法通过，tarball 能从包根与 testing 编译独立用例。
- [x] 离线回归覆盖并发、冻结、请求选项、编码、站点与 App 出口。
- [x] `pnpm test`、`pnpm typecheck:runtime`、`pnpm typecheck:tools`、`pnpm lint` 和 `git diff --check` 通过。
- [x] 专用目录构建四源 HTML 与 JSON，对比客户端迁移前后体积，保留 GBK 延迟初始化。

### Optional

- [ ] App 实机核对登录及游客阅读。

## Blockers

None
