---
kind: refactor
summary: 纯源定义、调用级运行时与兼容 App 出口。
---

# Change: source-devloop/runtime-core

## Proposal
将源解析与 App 协议分开：源返回内部模型，运行时管理请求和错误，App 负责全局安装、字符串序列化及兼容兜底。以 fqsk 贯通实际 HTML 入口，不扩展原生协议或错误 UI。

## Spec
### MODIFIED
- Requirement: 源定义导入无注册或原生副作用；search/info/chapter/find 返回类型化模型，content 返回字符串，App 出口保持既有字符串契约。
- Requirement: 缺必需数据、null、异常响应和原生拒绝是内部失败，保留源、操作、请求及根因；正常空搜索合法。App 沿用旧兜底并输出安全诊断，不把空字段模型当成功。
- Requirement: handler、参数次序和序列化不变；HTTP 头大小写不敏感、显式值优先，Content-Type 与原生参数一致；特殊协议原样传递，不合成 null 来源。
- Requirement: 服务、帮助和函数先安装再通知就绪；即时与延迟事件均只通知一次。env/bookurl/index 原样透传，未知 env 不被封闭枚举限制。
- Requirement: 类型与注册能力一致，拒绝旧顶层函数与 operations 混用；迁移期兼容分支不成为永久双接口。正式 HTML 测试使用临时输出，不改默认 dist。

## Design
纯定义和调用级上下文隔离平台副作用，App 是协议转换的唯一边界；内部错误与 App 兼容兜底分别维护，避免为改善诊断而猜测原生失败协议。fqsk 静态、动态正文共用已知失败提示校验，正常叙述不因包含提示词而被拒绝。

旧三源兼容分支已由 [operation-replay](2026-10-31_operation-replay.md) 移除，当前 types/source-kit 结构见 [design](../../specs/design.md)。历史新旧类型互斥是迁移保护，不是继续支持旧配置的承诺。

## Tasks
- [x] 建立纯源定义、内部模型、调用级请求/错误上下文并迁移 fqsk。
- [x] 完成头策略、App 安装/帮助/初始化及兼容出口，约束混合定义。
- [x] 交付独立语义、真实桥接和正式 HTML 回归，并写回稳定契约。

## Verify
### Required
- [x] 独立预期覆盖成功空结果、拒绝/null/503、必需字段、验证/加载/受限提示和动态两请求；内部失败与 App 兜底分别核对。
- [x] strict 类型检查及定向 ESLint 通过；真实 HTML 经实际桥接、仅替代 callHandler，核对参数、附加上下文、序列化、帮助和初始化。
- [x] 四源 HTML/JSON 与内存 bundle 一致，无 Node/测试/CLI 依赖；测试保持默认 dist 不变，体积及加载对照有实际结果。

### 关键验收证据
动态正文曾漏检已知失败提示，混合定义曾被类型放行，正式 HTML 测试曾改写默认产物；相应行为与编译负例均能拒绝原缺陷。最初动态后续响应为合成契约，真实链由 [fqsk 实录验收](2026-10-31_operation-replay.md#真实正文验收) 补齐。

运行时切片的同进程 Node VM 对照如下，各预热 10 次、测量 100 次，包含 VM 创建/编译/执行，不含网络和 DOM；单位为 ms，JS 为 UTF-8 bytes。

| 源 | 切片 JS bytes | median 基线→切片 | p95 基线→切片 |
| --- | --- | --- | --- |
| 69xku | 15246 | 0.189→0.173 | 0.247→0.233 |
| alicesw | 17383 | 0.196→0.183 | 0.261→0.244 |
| fqsk | 17272 | 0.188→0.168 | 0.205→0.184 |
| po18x | 17723 | 5.967→5.935 | 12.595→13.099 |

这些是历史切片数据，PO18 p95 有上升，不能宣称全面性能改善或代表当前 WebView。最终组合与人工验收由 [Group](2026-10-31_brief.md#验收依据) 统一记录。

## Blockers
None
