# source-kit 迁移指南

## 开发版发现与 UI 变更

根入口的 `findGroup` 已移除。将元组分组改为 `find.group('分类', [find.list('全部', '/all')])`。

继续从 `@oevery/qysg-source-kit/ui` 按需导入。更新自定义页面时按下表替换调用。

| 旧写法 | 当前写法 |
| --- | --- |
| `SettingsPageOptions`、`CommunityOptions` | `OpenSettingsOptions`、`CommunityPageOptions` |
| `settingsPage(ctx, group, options)` | `openSettings(ctx, group, options)` |
| `page({ styles: formStyles, ... })` | 移除 `formStyles` 导入和手工拼接，仅传自定义样式 |
| `button(label, id, disabled)` | `button(label, { action: id, disabled })` |
| `toggle(name, label, checked)` | `toggle({ name, label, checked })` |
| `field(label, control, hint, error)` | `field(label, control, { hint, error })` |

评论面板按用途选择 `content`、`comments` 或 `sorts`。动态评论要省略 `content`，显式传入 `undefined` 会生成空面板。使用通用 `tabs` 时由页面控制滚动，评论页自行恢复各主面板的位置。

行内头像用 `avatar(url, name)`，`row` 中的普通图片保留原比例。只有一项的 `select` 也会进入 `FormData`。所有 Tab 的静态控件会同时生成。不同面板的分段选择器需要独立选值时，使用不同的 `name`，或将同名控件分别放入独立的 `form()`。仅限定 DOM 查询范围无法隔离单选按钮。

## 从 source-kit 0.1 迁移到 0.2

升级作者项目时，改用具名配置和操作输入。App 回调及订阅字段沿用原协议。已有版本 1 场景可以原样回放，仍需使用与录制时一致的站点请求和默认 UA。

### 项目配置

将 `qysg.config.ts` 中的命名导出换成一个默认导出。`BASE_URL` 对应 `baseUrl`，`HOMEPAGE` 对应 `homepage`，`DEFAULT_UA` 对应 `defaultUserAgent`，`TIMEZONE` 对应 `timezone`，`META_DEFAULTS` 对应 `sourceDefaults`。

```ts
import { defineConfig } from '@oevery/qysg-source-kit'

export default defineConfig({
  baseUrl: 'https://reader.example.invalid',
  homepage: 'https://author.example.invalid',
  sourceDefaults: { author: '示例作者', enabledFind: false },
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

登录入口用 `{ kind: 'webview', url }`、`{ kind: 'form', fields }` 或 `null`。发现项使用 `kind: 'group' | 'list' | 'script' | 'webview'`，标题与列表可用 `find.group` 组合。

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
- `createRuntime` 返回的运行时使用新操作名和具名输入，例如 `runtime.execute('getContent', { chapterId })`。回放版本 1 场景时，`runSource(source, 'content', [chapterId], options)` 仍使用原操作名和位置参数数组。

### 回放和验证

已有场景时，原来的 `source replay <id> <operation> <JSON数组> --scenario <文件>` 收敛为单文件入口。`run` 和单次 `source record` 使用新操作名和 JSON 对象。

```sh
pnpm exec qysg source replay tests/fixtures/demo/content.scenario.json
pnpm exec qysg source run demo getContent '{"chapterId":"https://example.invalid/chapter/1"}' --scenario tests/fixtures/demo/content.scenario.json
pnpm exec tsc -p tsconfig.json
pnpm exec qysg source verify demo
pnpm exec qysg build
```

升级后按 [README](README.md#安装与配置) 从新安装的包获取同版本 Skill。浏览器、登录存储和 Cookie 等原生能力依赖 App 服务，离线测试可用 `createRuntime` 注入替身。随包的 `skills/qysg-source-authoring/references/getting-started.md` 说明了各能力的用法。
