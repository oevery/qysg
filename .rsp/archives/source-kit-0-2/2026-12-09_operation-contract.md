---
kind: feature
summary: 收敛作者操作签名并对齐 App 注册与历史回放
---

# Change: source-kit-0-2/operation-contract

## Proposal

让 `0.2` 书源用一套可推断的操作签名编写和测试。生成的 HTML 保持 App 协议，过去录制的场景继续验证迁移后的操作。先完成当前操作的闭环，新增原生服务与交互由 `source-kit-0-2/app-capabilities` 承担。

## Spec

### MODIFIED

- Requirement: 保留 `defineSource({ id, name, url, operations })`。有业务输入的操作签名使用 `(ctx, input)`，无业务输入的操作使用 `(ctx)`。下表为现有能力的作者契约与 App 映射。

| 作者操作 | 作者输入 | App 函数 |
| --- | --- | --- |
| `search` | `{ keyword, page, env? }` | `search` |
| `getBook` | `{ bookUrl }` | `info` |
| `getChapters` | `{ tocUrl, bookUrl? }` | `chapter` |
| `getContent` | `{ chapterId, bookUrl?, index? }` | `content` |
| `getDiscoveryEntries` | 无 | `getfinds` |
| `browse` | `{ url, page }` | `find` |
| `getLogin` | 无 | `getloginurl` |
| `login` | 无 | `login` |
| `getHelp` | 无 | `gethelp` |

- Requirement: `getLogin` 返回具名网页登录或表单描述，也可表示无登录入口。适配层输出规则要求的 URL、表单 JSON 或空字符串。保留现行默认帮助、搜索 `env` 的未知值及其他 App 位置参数的原值。参见[现行出口契约](../../specs/design.md#源定义与-app-出口)。
- Requirement: 验证作者定义时对未知或非函数操作给出源与字段诊断。识别常见 `0.1` 旧键时可提示替换名。作者类型、构建、Node 执行和 App 安装接受同一套操作定义。`0.1` 的源码签名由旧包承接。
- Requirement: 版本化场景读取边界将历史操作名和位置参数映射到作者操作。历史清单及响应、预期、请求匹配摘要仍可用。App 装配验证按实际回调类型核对返回。Node 通用执行继续限于允许的读取操作。

### Acceptance

#### Scenario: 一份定义服务 App、Node 和既有场景

- GIVEN 四个已迁移签名的书源、版本 1 场景，以及一个含旧操作名的无效定义。
- WHEN 构建、离线回放并调用生成的 HTML。
- THEN 原有场景仍产生预期结果，App 函数名、参数顺序与返回类型符合协议。缺少契约的操作在构建阶段报出具体字段，生成产物不出现未经声明的回调。

## Design

运行时采用具名输入。App 适配持有已支持回调的名称、入参转换、返回转换和失败约定，按实际实现注册并在就绪前装配。构建和执行共用作者定义校验。将历史场景的读取、归一化和 App 序列化放在各自适配入口，避免定义工厂出现两套签名。场景格式无需随作者 API 同步改版，记录器、测试和 CLI 在场景版本边界做映射。

## Tasks

- [x] 建立操作类型、定义校验、回调注册和各出口的成功及失败转换。
- [x] 迁移四个源的操作签名及调用方，保持站点请求、解析和标识。同步骨架与测试中会直接消费改动契约的代码。
- [x] 将版本 1 场景和录制输入接入位置参数映射。`verify` 检查实际注册的 App 函数，设计契约与架构说明已同步。

## Verify

### Required

- [x] `pnpm exec vitest run --no-cache` 共 272 项通过，0 失败、0 跳过。双类型检查与 `pnpm lint` 通过。构建入口回归验证旧键、非函数值及未支持回调均拒绝，既有产物保留。
- [x] 四源 `pnpm --silent source verify <id>` 均通过，合计回放 21 个现行场景并执行生成的 HTML。独立目录构建核对四源 HTML、单源 JSON 与合集。表单序列化、登录布尔值、默认帮助及失败兜底有构建和装配测试。
- [x] 以 HEAD `5ceef53` 的隔离副本对照，21 个当前场景的操作结果、请求指纹及次序一致。用临时迁移到新签名的改版前爱丽丝书源回放 6 个归档场景，覆盖可用的独立预期。架构 `rsp doctor` 通过。

### Conclusions

- 爱丽丝改版前的 6 个归档场景适用于旧站点实现。对新版站点实现，4 个解析失败与 2 个请求失配均和 `5ceef53` 基线一致。历史场景文件保持原样。
- App 输出核对使用离线生成的 HTML 与原生替身。未执行 App 实机或在线站点验证。

## Blockers

None
