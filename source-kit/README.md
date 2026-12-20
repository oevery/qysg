# @oevery/qysg-source-kit

使用 TypeScript 编写轻悦时光书源。包入口提供 `defineSource`、解析函数与共享类型，`/testing` 提供离线回放工具，`qysg` 命令负责生成骨架、验证和构建。

## 安装与配置

使用 Node.js 24，在自己的 ESM 项目中运行 `pnpm add @oevery/qysg-source-kit`。已安装的验证工具说明、TypeScript 配置和离线示例步骤见包内 `skills/qysg-source-authoring/references/getting-started.md`。

需要让项目中的 Agent 使用书源开发 Skill 时，从已安装的包导入与库版本配套的 Skill 和手册。在消费项目根目录运行：

```sh
npx skills add ./node_modules/@oevery/qysg-source-kit/skills/qysg-source-authoring
```

维护仓库时也可以直接从 GitHub 安装 `main` 上的开发版 Skill：

```sh
npx skills add oevery/qysg --skill qysg-source-authoring
```

## 编写一个书源

项目通过 `export default defineConfig({ baseUrl, sourceDefaults })` 配置部署地址和共用元数据。书源用 `defineSource({ id, name, url, operations })` 定义，每个操作通过 `(ctx, input)` 获取上下文和具名输入。随包的 `skills/qysg-source-authoring/examples/offline/` 包含可以直接回放、验证和构建的最小正文项目。

请求 JSON、复用 API 地址、配置会话与编码见包内 `skills/qysg-source-authoring/references/http.md`。已有项目升级时，按[迁移指南](MIGRATION.md)调整配置、源操作和命令。

### 展示与交互

从 `@oevery/qysg-source-kit/ui` 按需导入。`bookIntro` 用三色竖线区分更新与统计 `meta`、正文、字段与标签。`fields` 传入 `{ label, value, url? }`，`tags` 传入 `{ label, url? }`。提供 HTTP(S) 地址即可点击。操作按钮 `actions` 位于末尾，空组自动省略。正文自动调用根入口的 `cleanText` 清理空行和行首尾空白，保留组合表情。`chapterTag` 组合目录副标题。`formatDateTime` 保留站点时间，默认显示到分钟。下面的片段可放在书源定义旁，将 `actions` 传给 `defineSource`，在 `getContent` 中调用 `await chapterButton(ctx)`，将结果单独放在章末一行。行内段评使用 `commentBubble`。

```ts
import type { SourceContext, SourceDefinition } from '@oevery/qysg-source-kit'
import { action, chapterComments, communityPage } from '@oevery/qysg-source-kit/ui'

const actions: SourceDefinition['actions'] = {
  async comments(ctx, name) {
    const tabs = [{ id: 'chapter', comments: [{ id: '1', author: '读者', content: '期待下一章' }] }]
    await ctx.browser.sheet({ url: 'https://example.org', title: name, html: communityPage({ title: name, tabs }) })
  },
}
async function chapterButton(ctx: SourceContext) {
  return chapterComments({ count: 1, action: action('comments', '第一章'), width: await ctx.screenWidth() })
}
```

`book`、`chapter`、`paragraph` 自带书评、章评、段评名称。单个 Tab 自动隐藏导航，自定义项可指定 `label` 和 `content`，头尾插槽可传 `card`、`text` 等组件。静态列表只展示 `replies` 中已有的回复。动态列表通过页面 `script` 定义 `window.loadComments({ id, sort, page, parent })`，返回 `{ items, total?, more? }`。页码从 1 开始，`parent` 是展开回复时的评论 ID。

`sorts` 使用键值表，如 `{ latest: '最新', hot: '最热' }`。首项为默认值。共用的 `select` 会隐藏单个选项、将两三项排成分段按钮，更多选项使用下拉框。

动作参数会随正文缓存，仅传公开数据，处理器需校验输入。半屏脚本独立运行。`html()`、`styles` 和 `script` 仅接收作者可信内容。

## 构建与离线验证

使用 `pnpm exec qysg source replay <场景文件>` 离线重放单个场景。运行 `pnpm exec qysg source verify <id>` 检查类型、书源测试、默认场景和生成 HTML 的 App 出口，失败时可加 `--details` 查看定位信息。`pnpm exec qysg build` 生成 HTML 和订阅 JSON。进一步操作见包内 `skills/qysg-source-authoring/references/offline-verification.md`。
