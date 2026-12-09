---
kind: feature
summary: 对齐配置、CLI、骨架及随包书源作者指南
---

# Change: source-kit-0-2/authoring-workflow

## Proposal

让独立项目从安装到编写、回放和构建只需学习一套 `0.2` 写法。以实际候选包验证 IDE 所用声明、CLI、生成器和随包 Skill，覆盖人工与 Agent 的消费路径。

## Spec

### MODIFIED

- Requirement: 项目配置使用 `export default defineConfig({ baseUrl, sourceDefaults, ... })`，`sourceDefaults` 只提供需要覆盖的源元数据，`id`、`name`、`url` 由每个源提供。构建、运行、录制和验证消费同一配置归一化入口，包括 UA 默认值和原有显式覆盖的优先级。保留结果中的订阅地址、源身份及发布字段。
- Requirement: `qysg source replay <scenario-file>` 从清单读取源、操作与参数。`run` 提供显式输入。命令帮助、输入提示及诊断统一使用当前作者契约。保留默认离线、版本化 JSON 与退出状态，区分未知操作、缺场景和请求失配。
- Requirement: 生成器默认写当前公共 API，表单、查询、模型组装与页面读法采用已交付的帮助函数。页面规则未知时保留 `implementation.todo`。公开类型的 TSDoc 说明返回值、默认值、App/Node 适用范围、典型失败与代表用法。
- Requirement: 包 README、迁移说明和随包 Skill 展示唯一推荐写法。迁移说明给出操作、入参、配置、HTTP 响应与 CLI 的前后示例。保留从已安装候选包取得相应版本 Skill 的入口，运行时的 App 专用范围与作者参考一致。参见[现有开发与验证契约](../../specs/design.md#开发命令与验证)。

### Acceptance

#### Scenario: 第一次在独立项目使用候选包

- GIVEN 候选包和独立 ESM 项目，以及一个匹配的最小离线场景。
- WHEN 按随包说明创建配置与书源、检查类型、执行单场景回放和验证，并生成订阅。
- THEN README、补全、CLI 帮助与实际运行路径一致，工具能准确说明失败字段，包内 Skill 的必要引用可读。

## Design

公共 `defineConfig` 提供配置补全。Valibot 仅在 Node 侧校验配置、构建元数据与具名输入。配置加载器补默认值，构建在隔离模块作用域加载配置及源。`replay` 读取版本 1 场景，`run` 和录制把作者操作名及具名输入转为版本 1，复用原执行器。批量录制从 `tests/seeds/<id>.ts` 读取输入，构建拒绝 App 引用种子，并在切换产物前保护种子的真实路径。包 README 导航到迁移说明与随包手册。

## Tasks

- [x] 新配置入口与统一解析接到构建、执行和验证，迁移仓内配置，同时保留可观察的 UA、默认值和订阅输出契约。
- [x] 实现单场景文件回放。显式执行和录制使用与书源操作一致的输入，更新帮助、诊断、骨架及四源种子。
- [x] 完善公开 TSDoc、迁移说明、README 和随包 Skill。用实际打包链检查独立消费者。

## Verify

### Required

- [x] 288 项离线测试通过，0 失败、0 跳过。两套类型检查、lint 和差异检查通过。真实构建覆盖规范化订阅地址、非法地址回滚、拒绝打包链接种子及保护其真实路径。类型检查覆盖 GET/HEAD 请求体约束。实际 CLI 回归覆盖单场景入口、缺失文件、未知操作、录制种子的加载与字段诊断、输入及请求失配、离线限制和退出状态。App 装配覆盖完整及损坏的重定向响应。自定义 UA 同时通过单次录制、回放和生成 HTML 检查，显式请求头优先。
- [x] 本地 tarball 经 `test:pack` 检查，在独立 ESM 项目通过配置和骨架生成、严格类型检查、单文件回放、具名执行、使用 fetch 替身的批量录制、`verify` 与订阅构建。核对安装包的 README、迁移说明和 Skill 内容。仓内四源 `source verify` 共通过 21 个现行场景。

### Conclusions

- 独立 ESM 试用使用现有清单版本生成本地候选包。离线安装使用仓库锁文件中的 `tinyrainbow` 版本，设置仅应用于临时项目。

## Blockers

- requires `source-kit-0-2/common-transforms`: 用交付后的请求和解析选项生成骨架并验证实际作者示例。
- requires `source-kit-0-2/app-capabilities`: 记录实际可用的 App 服务、回调、参数和验证范围。
