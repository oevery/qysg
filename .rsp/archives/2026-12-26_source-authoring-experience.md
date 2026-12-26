---
kind: "feature"
summary: "统一书源测试的具名输入与 CLI 帮助，支持离线场景发现、回放和失败定位"
---

# Change: source-authoring-experience

## Proposal

让书源作者和 Agent 从命令帮助找到输入，选择样本、试查 HTML、执行测试并定位验证失败。范围为 Node 工具、测试 API 和配套手册。

## Spec

### ADDED

- Requirement: 按[工具契约](../specs/tooling.md)统一 CLI 和测试的作者操作与具名输入。回放沿用版本 1 场景与报告。命令帮助与选项校验共享定义，错误定位到安全字段。
- Requirement: 场景发现与验证共用文件范围。回放、证据和特定场景 App 失败给出文件。请求失配给出可判断的原因。HTML 查询可限定首个范围并限量展示。

### Acceptance

#### Scenario: 作者排查正文回放
- GIVEN 同一书源有两个正文场景
- WHEN 第二个场景发起意外请求
- THEN 验证报告指向第二个文件，单场景回放报告 unexpected-request。作者可用命令帮助确认选项，错误选项的诊断隐藏实参。

#### Scenario: 具名执行和离线回放
- GIVEN 书源和版本 1 场景
- WHEN 调用 runSource 传入 getContent 与章节标识，或用 replaySource 直接回放
- THEN 正文成功结果可推导为字符串，错误输入字段无法通过类型检查，场景回放强制离线。

## Design

公开 runSource 固定使用作者操作名、具名输入和可选的运行选项。无参操作传空对象。内部 runOperation 处理协议参数。CLI、录制种子与测试复用操作映射和输入校验。场景发现只读清单，严格回放加载响应。请求失配保留场景交换序号，按传输、方法、脱敏地址与既有指纹给出原因，HTML 截断只影响展示。

## Tasks

- [x] 场景发现、统一报告路径、混合请求失配定位与 HTML 范围查询和限量展示
- [x] 固定具名执行参数位置并关联操作与输入类型，迁移四源测试和示例
- [x] 统一命令选项与组合校验、帮助和安全诊断
- [x] 收敛录制映射、公开类型和内部执行入口
- [x] 同步作者手册、规范和迁移说明

## Verify

### Required

- [x] `pnpm check` 覆盖 lint、类型、CLI 和离线回归
- [x] 逐项比对命令帮助和总表的必填项与选项类型
- [x] 四源默认场景逐项发现并回放，核对操作和统计
- [x] 临时消费项目核对随包示例与类型正反例
- [x] `rsp check --focused` 和差异检查
- [x] 独立复审五项问题的修正和新增风险，结论为 `clean`

### Conclusions

- 临时消费项目使用工作区 SDK，打包产物、站点联网与 App 实机未验证。

## Blockers

None
