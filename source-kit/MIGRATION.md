# source-kit 迁移指南

按当前版本选择起点。0.1.x 项目先完成 [0.1 到 0.2 的迁移](#从-source-kit-01-迁移到-02)，再按下文升级。

## 从 source-kit 0.2 迁移到 0.3

在 Node.js 24 的 ESM 项目中运行 `pnpm add @oevery/qysg-source-kit@0.3.0`。已有的书源操作、项目配置和版本 1 场景可继续使用。升级时重点检查三处。

- 用过 `findGroup` 或从 `/ui` 导入原生展示函数的项目，改用[根入口的发现与展示 API](#发现菜单与原生展示)。
- 用 HTML 片段拼装页面的项目，改为[注册 Preact 组件](#自定义页面)。
- 测试中调用 `runSource` 的项目，改用[具名输入或直接回放场景](#测试与命令行)。

### 发现菜单与原生展示

把 `findGroup('分类', [['全部', '/all']])` 改为下面的写法。`find.group` 返回数组，组合多个分组时在菜单数组里用 `...` 展开。

```ts
import { find } from '@oevery/qysg-source-kit'

const entries = find.group('分类', [
  find.list('全部', '/all')
])
```

原来从 `@oevery/qysg-source-kit/ui` 导入的 `action`、`bookIntro`、`chapterTag`、`chapterComments`、`commentBubble`、`formatDateTime`、`formatMeta` 和 `formatWordCount` 现在从 `@oevery/qysg-source-kit` 导入。只用原生菜单、简介或正文按钮时，安装核心包即可。

### 自定义页面

原来用 `page`、`html`、`card` 等拼装页面的项目，改为在 TSX 中默认导出 Preact 组件。普通文字直接写入 JSX，点击脚本改为事件处理函数。原来的 `communityPage({ tabs })` 可用 `Tabs` 和 `CommunityPage` 组合，静态评论传 `comments`，动态评论传 `load({ page, sort, parent })`，返回 `{ items, more, total? }`。

1. 运行 `pnpm add preact@10`。在 `tsconfig.json` 的 `compilerOptions` 设置 `"jsx": "react-jsx"` 和 `"jsxImportSource": "preact"`，并让 `include` 覆盖 `src/**/*.tsx`。
2. 将[浏览页示例](README.md#浏览页与独立页面)保存为 `src/browse.tsx`。在主源 `src/demo.ts` 的 `pages` 中登记相对路径，页面组件从 `@oevery/qysg-source-kit/ui` 导入。
3. 从发现菜单直开页面时，将 `enabledFind` 设为 `true`，按下例把入口并入现有书源。需要等待全屏页面返回时，在命名动作中用 `await ctx.page.open('browse', { title: '找书' })`。阅读时打开半屏评论用 `ctx.page.sheet`。

```ts
import { defineSource, find } from '@oevery/qysg-source-kit'

export default defineSource({
  id: 'demo',
  name: '示例',
  url: 'https://example.invalid',
  enabledFind: true,
  pages: { browse: './browse.tsx' },
  operations: {
    async getDiscoveryEntries(ctx) {
      return [
        find.webview('找书', ctx.page.url('browse', { title: '找书' }))
      ]
    },
  },
})
```

直接实现 `BrowserService` 的测试替身需补充 `startHtml({ title, html })`，返回 `Promise<string>`。通过 `createRuntime` 注入部分浏览器服务时，只需提供测试用到的方法。

### 测试与命令行

`runSource` 的第二个参数改用作者操作名，第三个参数传具名输入，第四个参数传可选运行配置。例如，`runSource(source, 'content', [chapterId], options)` 改为 `runSource(source, 'getContent', { chapterId }, options)`。无参操作传空对象，如 `runSource(source, 'getHelp', {})`。若操作名是联合类型，先按名称分支，再传对应输入。

已有场景可直接交给 `replaySource`。例如，随包离线示例的 `tests/sources/demo.test.ts` 可直接验证正文。回放使用场景中记录的操作和输入。

```ts
import { loadScenario, replaySource } from '@oevery/qysg-source-kit/testing'
import { expect, it } from 'vitest'
import source from '../../src/demo.js'

it('回放正文', async () => {
  const scenario = loadScenario('tests/fixtures/demo/content.scenario.json')
  const result = await replaySource(source, scenario)
  expect(result.status).toBe('success')
  expect(result.data).toBe('第一章')
})
```

| 受影响的调用 | 迁移操作 |
| --- | --- |
| 用 `Operation` 标注场景操作 | 改用 `Scenario['operation']`。`Operation` 现在表示作者读取操作，如 `getContent`。可用 `RunResult<'getContent'>` 标注执行结果 |
| 手写场景或解析执行报告 | 保留 `content` 等协议名和场景位置参数。读取时会校验参数类型和数量。正文省略 `bookUrl` 但提供 `index` 时写 `[chapterId, null, index]` |
| 脚本读取 `source help` | 将 `commands.replay` 字符串改读 `commands.replay.usage`。必填项和选项类型分别在 `required` 和 `options` 中，也可运行 `source replay --help` |
| 保存录制或关联验证结果 | 用 `source run` 保存录制时，同时指定 `--record` 和 `--outdir`。`verify` 报告的 `runs[].file` 和 `checks[].scenario` 都相对命令运行目录解析 |

### 验证升级

将 `demo` 和场景路径换成自己的书源，在项目根目录运行以下命令。`verify` 需要目标源测试和回放场景。构建会替换输出目录，请使用专用目录。

```sh
pnpm exec tsc -p tsconfig.json --noEmit
pnpm exec qysg source replay tests/fixtures/demo/content.scenario.json --details
pnpm exec qysg source verify demo --profile
pnpm exec qysg build --outdir dist
```

随包示例应回放出「第一章」，`verify` 返回 `passed`，构建生成 `dist/html/demo.html`、`dist/json/demo.json` 和 `dist/json/all.json`。有独立页面时，再从发现菜单打开页面并检查输入和返回行为。需要回退时，一并恢复升级前的书源代码、依赖清单和锁文件，重新安装并构建。

## 从 source-kit 0.1 迁移到 0.2

升级作者项目时，改用具名配置和操作输入。App 回调及订阅字段沿用原协议。已有版本 1 场景可以原样回放，仍需使用与录制时一致的站点请求和默认 UA。

### 项目配置

将 `qysg.config.ts` 中的命名导出换成一个默认导出。`BASE_URL` 对应 `baseUrl`，`HOMEPAGE` 对应 `homepage`，`DEFAULT_UA` 对应 `defaultUserAgent`，`TIMEZONE` 对应 `timezone`，`META_DEFAULTS` 对应 `sourceDefaults`。

```ts
import { defineConfig } from '@oevery/qysg-source-kit'

export default defineConfig({
  baseUrl: 'https://reader.example.invalid',
  homepage: 'https://author.example.invalid',
  sourceDefaults: { author: '示例作者' },
})
```

从 `sourceDefaults` 删除 `id`、`name` 和 `url` 占位。每个源继续定义真实身份。显式配置过的 UA 应保留到 `defaultUserAgent`。

### 书源操作和模型

在 `operations` 中替换旧方法。以正文为例，`content(ctx, url, bookurl, index)` 改为 `getContent(ctx, { chapterId, bookUrl, index })`。

| 原方法 | 新方法 | 具名输入 |
| --- | --- | --- |
| `search` | `search` | `{ keyword, page, env? }` |
| `info` | `getBook` | `{ bookUrl }` |
| `chapter` | `getChapters` | `{ tocUrl, bookUrl? }` |
| `content` | `getContent` | `{ chapterId, bookUrl?, index? }` |
| `getfinds` | `getDiscoveryEntries` | 无 |
| `find` | `browse` | `{ url, page }` |
| `gethelp` | `getHelp` | 无 |
| `getloginurl` | `getLogin` | 无 |
| `login` | `login` | 无 |

从 `response.text` 读取解码后的 HTTP 响应文本，从 `response.bodyBase64` 读取原始字节的 Base64 表示，分别替代 `response.data` 和 `response.body`。需要同时取得响应和 DOM 时用 `ctx.requestPage(url, options)`，只使用 DOM 时用 `ctx.fetchPage(url, options)`。请求选项仍使用 `body` 表示已编码请求体。常规查询与表单可分别用 `query` 和 `form`。

将 `ctx.fetchPage(url, 'info')` 改为 `ctx.fetchPage(url, { debugType: 'info' })`。页面请求默认 GET，提交 `body`、`form` 或 `json` 时设置 `method: 'POST'`。已有的小写 `get` 和 `post` 仍可用。

登录入口用 `{ kind: 'webview', url }`、`{ kind: 'form', fields }` 或 `null`。发现菜单改用根入口的 `find` 构造，控件及列表接入见[作者手册](README.md#作者手册)中的 `references/presentation.md`。

将 `src/demo.ts` 内的 `testSeeds` 移到 `tests/seeds/demo.ts` 的默认导出。把原来的 `content: 'https://example.invalid/chapter/1'` 改为具名输入。

```ts
import type { TestSeeds } from '@oevery/qysg-source-kit'

export default {
  getContent: { chapterId: 'https://example.invalid/chapter/1' },
} satisfies TestSeeds
```

### 类型与测试替身

- 根入口移除了 `ResolvedMeta`。项目共享配置使用 `SourceDefaults`，需要所有字段的书源元数据使用 `Required<SourceMeta>`。
- `Book.coverUrl` 和 `Book.intro` 仍可传字符串。读取时先用 `typeof` 判断，遇到对象时分别读取 `coverUrl.url` 和 `intro.html`。
- 自定义 `HttpTransport.request` 或编写测试替身时，从 `@oevery/qysg-source-kit/testing` 导入 `TransportOptions` 和 `TransportResponse`。传输层仍返回 `data` 和 `body`，运行时将它们转换为书源操作读取的 `text` 和 `bodyBase64`。
- `createRuntime` 返回的运行时使用新操作名和具名输入，例如 `runtime.execute('getContent', { chapterId })`。测试调用的调整见[测试与命令行](#测试与命令行)。

### 回放和验证

已有场景时，原来的 `source replay <id> <operation> <JSON数组> --scenario <文件>` 收敛为单文件入口。`run` 和单次 `source record` 使用新操作名和 JSON 对象。

```sh
pnpm exec qysg source replay tests/fixtures/demo/content.scenario.json
pnpm exec qysg source run demo getContent '{"chapterId":"https://example.invalid/chapter/1"}' --scenario tests/fixtures/demo/content.scenario.json
pnpm exec tsc -p tsconfig.json
pnpm exec qysg source verify demo
pnpm exec qysg build
```

升级后按 [README](README.md#安装-agent-skill) 从新安装的包获取同版本 Skill。浏览器、登录存储和 Cookie 等原生能力依赖 App 服务，离线测试可用 `createRuntime` 注入替身。
