---
kind: feature
summary: 四源共享操作执行、受控录制和离线回放，真实正文由独立预期验收。
---

# Change: source-devloop/operation-replay

## Proposal
让四源在 App、Node 录制与离线回放中执行同一套请求和解析逻辑，提供可定位的失败、有限预算和取消；修正关键词截断、编码丢字符、目录循环及异常录制风险。

## Spec
### ADDED
- Requirement: App 与 Node 共享源操作和运行时，环境只替换网络、DOM、缓存等外部边界；Node 独立注入 DOM，不安装全局服务，原生登录或特殊协议不可用时明确 unsupported。
- Requirement: 无源或未完成解析器也能导入已有页面，未知信息保留未知；有效录制从实际操作保存输入、请求和响应，失败响应可保留 candidate，不覆盖历史成功样本或自动成为预期。
- Requirement: 回放匹配方法、编码 URL/body、规范化头和操作次序；意外请求、缺响应、多余或未消费响应失败，不回退真实网络。历史 HTML 的合成请求适配不升级为 recorded。
- Requirement: 正常空结果、网络/解析失败、mismatch、timeout、cancelled、unsupported 分别报告，携带源/操作、请求关联及字段路径；默认摘要脱敏，细节按需读取。
- Requirement: 单请求、操作和目录预算有有限默认值及报告；取消/截止后无后续请求、成功提交或迟到回写，DOM、计时器和监听清理。
### MODIFIED
- Requirement: 四源查询保持输入语义，UTF-8/GBK 检测不可表示字符和非法输入；旧未支持编码明确拒绝，不静默删除或假称全编码支持。
- Requirement: PO18 防循环、章节去重、连续索引；预算耗尽、后续页失败或循环不能作为完整/部分目录成功。失败录制保护旧样本并保留可用诊断。

## Design
runSource 调用同一 createRuntime 和源操作，通过独立 DOM、受控 transport 和场景指纹隔离平台差异。默认单请求 10000ms、操作 30000ms、目录 100 页，报告实际预算；这些是异步 I/O 约束，不是任意代码沙箱。

record 只从 testSeeds 取操作输入，不另写请求模板；samples 以完整独立目录发布 recording/candidate，过滤已知凭据头。四源与生成骨架同步迁入 operations，删除旧类型、legacy 和全局安装分支。稳定契约归 [design](../../specs/design.md#本地执行与回放)。

## Tasks
- [x] 交付独立 DOM、调用预算/取消、请求感知回放及失败候选。
- [x] 迁移四源和录制器，修正关键词、编码、分页及旧接线。
- [x] 用真实 fqsk 两响应及独立正文预期完成语义验收。

## Verify
### Required
- [x] 四源实际操作和 App HTML 核对独立字段/请求；错方法/地址/body、缺/多/同 URL 响应、503/null、正常空结果及操作隔离有回归。
- [x] PO18 多页/去重/循环/预算/后续失败有限终止；永不完成请求、独立操作截止、主动取消及迟到响应无后续副作用，真实 SIGINT 为 cancelled/130。
- [x] 导入不联网或猜元数据，录制和文件故障保护旧材料；验证页不能被录为正常空列表，正文两端分别核对独立语义。
- [x] 双类型、lint、构建及最终组合回归通过，四源 HTML/JSON 一致且无 Node 工具依赖，见 [Group](2026-10-31_brief.md#验收依据)。

### 真实正文验收
fqsk read-462749.html 的真实入口/后续响应冻结于 [content-live 场景](../../../sources/tests/fixtures/fqsk/content-live.scenario.json)，预期来自独立浏览器观察与 HTMLParser 交叉核对：[4314 字符、22 段](../../../sources/tests/fixtures/fqsk/content-live.expected.json)。

录制曾报告 success，但解析结果混入 67 个 aria-hidden 干扰字符，得到 4381 字符；独立摘要拒绝后，仅在 fqsk 动态分支去除隐藏子树，原响应和预期不改。源测试与正式 HTML 均能复现原错误并验证修复，避免把请求成功或两端一致当作正文正确。

关键词/编码/循环反例及无效 find 页检查归源与 [运行器测试](../../../sources/tests/node/run.test.ts)；三源完整实录和默认 17 场景由 [source-live-acceptance](../2026-10-31_source-live-acceptance.md#默认真实回归) 承接。PO18 延迟构造 GBK 表的历史 Node VM median 为 6.998→0.221ms、p95 为 15.537→0.305ms，不代表网络操作或 WebView 性能。

### Limits
停止等待不等于原生 I/O 已取消，不保证抢占同步死循环。样本不证明其他书籍、认证状态或站点持续可用；未测量 AI 轮次/耗时收益。

## Blockers
None
