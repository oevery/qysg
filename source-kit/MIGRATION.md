# source-kit 迁移指南

按项目正在使用的接口选择章节。已发布的 0.1 项目先读 [0.2 迁移](#从-source-kit-01-迁移到-02)。跟随仓库开发版的项目只需核对用过的中间接口。

## 开发版测试与命令行

- 从 `@oevery/qysg-source-kit/testing` 导入 `runSource`。将 `runSource(source, 'content', [chapterId], options)` 改为 `runSource(source, 'getContent', { chapterId }, options)`。第三个参数固定为业务输入，第四个参数为可选的运行选项。无参操作使用 `runSource(source, 'getHelp', {}, options)`。操作名是联合类型时，先按名称分支再传入对应输入。已有场景直接调用 `replaySource(source, scenario)`。
- `Operation` 使用作者操作名。原来标注场景操作的地方改用 `Scenario['operation']`。版本 1 场景和执行报告仍用 `content` 等协议名。可用 `RunResult<'getContent'>` 标注具名执行的结果。
- 解析 `source help` 输出的脚本从 `commands.replay.usage` 读取用法，从 `commands.replay.required` 和 `commands.replay.options` 读取必填项和选项类型。也可以运行 `source replay --help` 直接取得该命令的帮助。使用 `source run` 保存录制时同时传入 `--record` 和 `--outdir`。
- `verify` 输出中的 `runs[].file` 和 `checks[].scenario` 统一相对命令运行目录，可直接按路径关联。

## 开发版发现与 UI 变更

### 原生展示与发现

根入口的 `findGroup` 已移除。将元组分组改为 `find.group('分类', [find.list('全部', '/all')])`。

普通源从根入口导入 `bookIntro`、`action`、`chapterTag`、`chapterComments`、`commentBubble`、格式化函数和 `openSettings`。

### 独立页面与 Preact

独立页面项目安装 `preact@10` 并按 [浏览页示例](README.md#浏览页与独立页面)配置 TSX。

| 旧调用 | 迁移操作 |
| --- | --- |
| `pages/<id>.ts` 和 `openPage(ctx, options)` | 在主源 `pages` 中声明 TSX 相对路径，调用 `ctx.page.open(name, options)` |
| `PageEntry`、`mountLibrary`、`libraryPage` | 默认导出 Preact 函数，使用 `BrowsePage` 与 `useSource()` |
| `ctx.openBook`、`ctx.searchBooks` | 页面使用 `ctx.app.openBook`、`ctx.app.searchBooks` |
| HTML 片段、脚本、`tabs` | 改用 JSX、事件属性与 `Tabs`，文本直接放入 JSX |
| `communityPage` | 在 TSX 中组合 `Tabs`、`CommunityPage`，通过 `load` 传入加载器 |
| `openSettings` 自定义布局脚本 | 注册 `SettingsPage`，指定 `page`、`panels` 与 `descriptions` |
| `sheet`、操作菜单、提示 | 用 `Sheet` 放置表单或菜单按钮，使用 `useSource().notify(message)` 显示轻提示，返回值可提前关闭提示 |
| 表单、确认框、折叠内容和加载状态 | 使用原生 JSX 表单、`dialog`、`details`，自定义加载区使用 `qysg-skeleton`，空态和重试可交给 `BrowsePage` |
| `bookCard.extra` | 将额外内容放进 `<BookCard book={book} {...actions}>`，通过 `card(book, actions)` 复用详情和作者搜索 |
| 主题色、深色主题色、圆角和密度 | 在页面 CSS 中按主题覆盖 `--qysg-accent`、`--qysg-control-radius`、`--qysg-control-height` 和间距变量 |

### 浏览组件改名

`LibraryPage`、`useLibrary`、`LibraryOptions`、`LibraryQuery`、`LibraryBook` 改用 `BrowsePage`、`useBrowse`、`BrowseOptions`、`BrowseQuery`、`BookItem`。模板的 `grid` 改为 `layout="grid"`，搜索栏与筛选组件接收 `browse`。默认历史键为 `qysg.browse.history`。

仓内运行 `pnpm dev`，从「轻悦 UI 探测 V5」的「组件预览」查看上述用法。切回目标书源后，用「最终产物」复查同一页面和主源动作。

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
- `createRuntime` 返回的运行时使用新操作名和具名输入，例如 `runtime.execute('getContent', { chapterId })`。测试调用的调整见[开发版测试与命令行](#开发版测试与命令行)。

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
