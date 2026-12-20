---
name: qysg-source-authoring
description: 使用 @oevery/qysg-source-kit 编写和修复轻悦时光书源，适配站点改版，用离线场景验证搜索、详情、目录和正文。适用于独立作者项目与 qysg 仓内示例。
---

# 开发轻悦时光书源

找到含 `qysg.config.ts` 的书源项目。以下路径和命令以独立项目为基准。首次配置或生成骨架时，读[作者入门](references/getting-started.md)。需要先跑通完整验证时，在空项目复制[离线示例](references/getting-started.md#跑通离线示例)。

- 处理 API、登录态、表单或字符编码时，读 [HTTP 与会话](references/http.md)。
- 编排简介、目录副标题或接入正文点击、评论半屏时，读[展示与交互](references/ui.md)。优先复用 `/ui` 组件，将可缓存的点击动作注册在书源的 `actions` 中。

在 qysg 仓内，书源项目位于 `sources/`。从仓库根目录运行命令时，源、测试和场景路径加 `sources/` 前缀，`pnpm exec qysg source …` 写作 `pnpm --silent source …`。仓库的 `sources/README.md` 按站点列出了实例，公共运行时与 App 桥接的归属见根 `CONTEXT.md`。

## 修复已有书源

从 `tests/sources/<id>.test.ts` 和 `tests/fixtures/<id>/` 找到出问题的操作。用目标源测试复现，需要定位具体请求时用[单场景回放](references/offline-verification.md)。根据响应和独立观察核对字段，修改 `src/<id>.ts` 中对应的 operation。

局部修复运行 `pnpm exec vitest run tests/sources/<id>.test.ts`，并遵循消费项目的 lint 要求。需要核对生成 HTML 的完整 App 出口时，运行 `pnpm exec qysg source verify <id>`。

## 新增书源或适配整站改版

新增时用 `pnpm exec qysg source new` 生成骨架，完整示例见[编写一个书源](references/getting-started.md#编写一个书源)。按站点实际支持的能力替换 `implementation.todo`。整站改版沿用已有源和历史样本。

选同一本书，从搜索结果进入详情，使用详情给出的目录地址，再用目录中的章节地址读取正文。以独立观察确认书名、地址、章节顺序和正文边界。编写目标源回归，至少保留一个离线场景，运行 `pnpm exec qysg source verify <id>`。

## 材料不足时

先用已有响应。只有 HTML 或 DOM 时，可以离线 `source import` 留存素材；需要回放或冻结时，按[离线验证手册](references/offline-verification.md#准备回归材料)补齐对应场景和证据。需要补采时，按已获授权的站点和操作采样，原始材料放在项目忽略目录。qysg 仓内使用 `sources/tests/fixtures/imports/`，采样和冻结分别见仓库的 `docs/guides/sampling.md` 和 `docs/guides/fixtures.md`。

需要长期保留新回归时，按[离线验证手册](references/offline-verification.md)固定 fixture。报告通过、失败、跳过数量与覆盖缺口，分别标明离线回归、在线访问和 App 实机的实际结果。
