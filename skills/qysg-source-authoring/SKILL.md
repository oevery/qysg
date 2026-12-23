---
name: qysg-source-authoring
description: 使用 @oevery/qysg-source-kit 开发、修复和验证轻悦时光（qysg）书源。
---

# 开发轻悦时光书源

按站点实际支持的能力实现书源。优先复用 source-kit 的公开 API，站点特有的请求、解析和展示逻辑留在书源中。

以含 `qysg.config.ts` 的项目为根目录，按任务查阅对应手册。

| 任务 | 手册 |
| --- | --- |
| 配置项目、生成骨架、跑通示例 | [作者入门](references/getting-started.md) |
| 请求、登录态、表单、编码 | [HTTP 与会话](references/http.md) |
| 简介、目录副标题、正文点击、Preact 浏览页、评论、半屏与设置 | [展示与交互](references/ui.md) |
| 回放请求、导入页面、冻结样本、排查验证失败 | [离线验证](references/offline-verification.md) |

## 实现与验证

- **局部修复**　从书源定义、相关实现、测试和已有响应定位问题。按影响范围补充回归，运行 `pnpm exec vitest run tests/sources/<id>.test.ts`。涉及生成 HTML 的 App 出口时，再运行 `pnpm exec qysg source verify <id>`。
- **新增或整站改版**　新增用 `pnpm exec qysg source new` 生成骨架，替换 `implementation.todo`。改版沿用已有书源和历史样本。为目标源编写测试，至少保留一个离线场景，运行 `pnpm exec qysg source verify <id>`。

按独立观察确定预期。具备完整阅读链路时，用同一本书核对搜索、详情、目录和正文之间的标识、章节顺序与内容边界。

优先使用已有响应。仅在授权的站点和操作范围内联网采样或录制，原始材料放在项目忽略目录。分别说明离线回归、在线访问和 App 实机的实际结果，报告通过、失败、跳过数量及覆盖缺口。

## qysg 仓内开发

从仓库根目录运行时，书源、测试和场景路径加 `sources/` 前缀，`pnpm exec qysg source …` 改用 `pnpm --silent source …`。站点示例见 `sources/README.md`。原始材料放在 `sources/tests/fixtures/imports/`，采样和冻结见 `docs/guides/sampling.md` 与 `docs/guides/fixtures.md`。
