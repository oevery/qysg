# 书源作者入门

## 安装与配置

使用 Node.js 24，在自己的 ESM 项目（`package.json` 设置 `"type": "module"`）中安装已发布的库和验证工具。

```sh
pnpm add @oevery/qysg-source-kit
pnpm add -D typescript@6.0.3 vitest@5.1.2
```

试用开发版本时，见仓库的[本地安装说明](https://github.com/oevery/qysg#本地试用候选包)。

**esbuild 安装脚本**用于检查当前平台的构建工具。

- **npm** 提示 `install-scripts` 时，若安装和构建正常，可直接继续。用 `npm install-scripts ls` 查看脚本，确认信任后可运行 `npm install-scripts approve esbuild`。
- **pnpm 11** 报告 `ERR_PNPM_IGNORED_BUILDS` 并列出 `esbuild` 时，运行 `pnpm approve-builds`，选中 `esbuild`。

需要为 Agent 安装 Skill 时，从消费项目根目录导入已安装版本的 Skill。导入后用 Skill 内的相对链接打开随包手册与示例。

```sh
npx skills add ./node_modules/@oevery/qysg-source-kit/skills/qysg-source-authoring
```

## 跑通离线示例

在已安装上述依赖的空 ESM 项目中，复制随包的 [正文示例](../examples/offline/)。示例提供项目配置、最小 `getContent`、合成 HTML 响应、场景和一条正文断言。复制后去掉测试文件的 `.example` 后缀，让 Vitest 发现项目里的测试。

```sh
cp -R ./node_modules/@oevery/qysg-source-kit/skills/qysg-source-authoring/examples/offline/. .
mv tests/sources/demo.test.ts.example tests/sources/demo.test.ts
pnpm exec qysg source replay tests/fixtures/demo/content.scenario.json --details
pnpm exec qysg source verify demo
pnpm exec qysg build
```

回放应返回 `success` 和正文 `第一章`，验证应返回 `passed`。示例使用合成响应。构建产物见[构建与离线验证](#构建与离线验证)。

## 配置自己的项目

在项目根目录创建 `qysg.config.ts`。`baseUrl` 是部署后提供 HTML 和 JSON 的地址，`homepage` 用于 App 帮助。可按需设置 `defaultUserAgent`，构建和回放会使用同一默认 UA。

默认使用 `html/demo.html` 这样的文件路径。若托管服务可直接用 `html/demo` 访问同一页面，可设置 `cleanUrls: true`。订阅 JSON 和首页链接会省略 HTML 后缀，详情页通过上级目录返回首页。直接在浏览器打开 `dist/index.html` 时，页面脚本会切换到本地文件路径。

```ts
import { defineConfig } from '@oevery/qysg-source-kit'

export default defineConfig({
  baseUrl: 'https://reader.example.invalid',
  homepage: 'https://author.example.invalid',
  sourceDefaults: { author: '示例作者', enabledFind: false },
})
```

`sourceDefaults` 只写需要覆盖的元数据，每个书源提供自己的 `id`、`name`、`url`。书源显式设置的标量优先。`scripts` 按书源在前、项目在后合并。`timezone` 默认 `Asia/Shanghai`。

在 `tsconfig.json` 中启用 `strict` 和 `noEmit`，选用 `target: "ES2022"` 和 `module: "NodeNext"`。

## 编写一个书源

生成器默认创建 `src/<id>.ts`。拆分书源时，将入口移到 `src/<id>/index.ts`，调整相对导入，辅助模块可以和入口放在同一目录。工具只发现这两种路径，忽略没有 `index.ts` 的子目录。入口的 `<id>` 必须与书源 ID 完全一致，同一 ID 只能保留一个入口，判重时忽略大小写。

已复制离线示例的读者可直接编辑 `src/demo.ts`，跳过下面的生成命令。新项目从根目录运行生成器，再用实际站点规则替换骨架中的每个 `implementation.todo`。

```sh
pnpm exec qysg source new demo --name 示例 --url https://example.invalid --no-find
```

下面的最小实现只提供正文操作。假设响应包含 `<article><p>第一章</p></article>`，它会返回 `第一章`。将 `src/demo.ts` 替换为：

```ts
import { defineSource, readContent } from '@oevery/qysg-source-kit'

export default defineSource({
  id: 'demo',
  name: '示例',
  url: 'https://example.invalid',
  operations: {
    async getContent(ctx, { chapterId }) {
      const page = await ctx.fetchPage(chapterId)
      return readContent(ctx, page, 'article', { baseUrl: chapterId, imageLayout: 'block' })
    },
  },
})
```

插图用 `imageLayout: 'block'` 独立成段。默认按 `src`、`data-src` 取值。遇到占位图可传 `image: { attributes: ['data-original', 'src'] }`。需要筛图或附加请求头时，`image.resolve(element, src)` 接收补全后的地址，返回地址、`ImageReference` 或 `null`。仅取文字用 `image: false`。

从 `ctx` 获取页面、原始响应或复用 API 配置，见 [HTTP 与会话](http.md)。

详情可用 `createBookDetail` 校验必填字段，书单用 `bookList`，分页目录用 `chapterPages`。App 适配层负责序列化。站点选择器、字段、目录回退和特殊请求由书源定义。

## 使用 App 能力

用 `bookIntro` 构造简介，`chapterTag` 生成目录副标题。要让读者点击章末按钮打开评论半屏，参照[展示与交互](ui.md)中的 `ctx.browser.sheet` 示例。

- 用 `const result = await ctx.browser.startHtml({ title, html })` 打开内置中文页面，确认后从返回的 HTML 读取页面标记。书源和页面脚本独立运行，持久化交给书源侧的 `ctx.cache`。
- `ctx.browser.open({ url, mimeType? })` 交给系统打开。`start({ url, title, headers?, intercept? })` 启动前台浏览器。`load({ url, script?, html?, body?, headers?, capture? })` 加载 WebView，可按地址或源码捕获。启用拦截时，在 `operations.shouldAllowNavigation(ctx, { url })` 返回是否放行。
- `ctx.cache.get/set/remove` 访问源内字符串存储。表单登录在 `login` 中通过 `await ctx.cache.getLoginInfo()` 读取输入。空值为 `null`，其他 JSON 值由书源校验字段。`ctx.cookie.get/set/remove` 按 URL 操作 Cookie，`getCookie/setCookie` 可指定名称。离线测试可向 `createRuntime` 注入所需服务，未注入的能力报告 `unsupported`。
- `getSearchFilter`、`getDiscoveryFilter` 返回筛选页 URL、Base64 HTML 的 data URL 或空串。普通分类可用 `find.group('分类', [find.list('全部', '/all?page={{page}}')])` 生成，混合入口使用下方的 `find`。
- 简介可传纯文本或 `{ html }`。封面和 `contentImage()` 共用 `{ url, headers?, js?, imageDecode? }`，正文的换行由源决定。图片附加选项由库序列化为标准 JSON，可与 Base64 图片共用。普通 URL 携带选项时将逗号编码为 `%2C`。启用 `imageDecode` 需实现 `decryptImage(ctx, { url, imageBase64 })` 并返回 `Uint8Array`。

实际 HTML 的离线验证覆盖回调和原生参数。登录表单 `select`、购买、朗读及事件的作者接口仍待 App 证据确认。图片布局、段评及点击行为需在目标 App 中验证。

## 发现菜单与设置

`find.group` 返回包含标题的数组。用 `find.title` 插入独立标题，`find.list`、`find.script` 和 `find.webview` 分别创建列表、脚本和网页。网页拦截用 `find.webview('登录', url, { intercept: true })`，配合 `shouldAllowNavigation`。宽度可选 `default`、`half`、`full`，下拉、输入和按钮仅支持前两种。

```ts
import type { SourceContext } from '@oevery/qysg-source-kit'
import { defineSource, find } from '@oevery/qysg-source-kit'
import { action } from '@oevery/qysg-source-kit/ui'

async function refresh(ctx: SourceContext, message: string) {
  try {
    await ctx.refreshExplore()
  }
  catch {
    ctx.notify(`${message}，请手动刷新发现页`)
    return
  }
  ctx.notify(`${message}，点击右上角刷新书单`)
}

const settings = find.settings({
  channel: find.select({
    title: '频道',
    options: ['全部', '文学'],
    default: '全部',
    action: action('changed'),
  }),
  keyword: find.input({
    title: '关键词',
    action: action('changed')
  }),
})

export default defineSource({
  id: 'demo',
  name: '示例',
  url: 'https://example.org',
  operations: {
    async getDiscoveryEntries(ctx) {
      return find.group('发现', [
        ...await settings.entries(ctx),
        find.button('恢复默认', action('reset')),
        find.webview('帮助', 'https://example.org/help'),
        find.list('新书', '/new?page={{page}}', 'half'),
      ])
    },
  },
  actions: {
    async changed(ctx) {
      const { channel } = await settings.read(ctx)
      await refresh(ctx, `当前频道为${channel}`)
    },
    async reset(ctx) {
      await settings.reset(ctx)
      await refresh(ctx, '已恢复默认设置')
    },
  },
})
```

在 `browse`、`search` 等操作里用 `await settings.read(ctx)` 获取最新值。示例的 `channel` 推导为 `'全部' | '文学'`，`keyword` 为字符串。App 用控件标题作源内缓存键，改名后会读新键。标题应唯一，避开 `LoginInfo` 和自有缓存键。下拉保存选项文本。空值或过期选项回退到默认值，输入框缺省为空串。读取失败会抛出错误。重置只移除本组标题键。

macOS 轻悦时光 2.2.1213（294）可在「所有发现」中操作这些控件。实测 `ctx.refreshExplore()` 可让主发现页重取菜单，当前列表仍需手动刷新。保持列表地址稳定，按需提示读者刷新。该版本的原生输入框首次未显示默认值，重新打开后也未回显已保存文本。重启后仍可用 `settings.read(ctx)` 读取已保存值。需要查看或编辑原文时使用网页设置，恢复后用新操作核对缓存。

## 构建与离线验证

```sh
pnpm exec tsc -p tsconfig.json
pnpm exec qysg build
```

构建默认写入项目的 `dist/`。例如，从其他目录运行 `qysg --project ./my-sources build` 会生成 `./my-sources/dist/`。其中 `html/demo.html` 是书源页面，`json/demo.json` 是单源订阅，`json/all.json` 是合集，部署地址由 `baseUrl` 决定。构建会替换整个输出目录，显式 `--outdir` 的相对路径从调用目录解析，请使用专用目录。

准备好源测试和场景后，按[离线验证手册](offline-verification.md#检查结果)检查生成的 App 出口。全部选项见 `pnpm exec qysg source help`。
