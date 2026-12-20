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

每个书源使用 `src/<id>.ts` 作为入口，文件名与书源 ID 一致。`src/` 顶层的所有 `.ts` 文件都会参与书源发现，辅助模块放在 `src/<id>/` 或 `src/shared/` 子目录。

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
      return readContent(ctx, page, 'article')
    },
  },
})
```

从 `ctx` 获取页面、原始响应或复用 API 配置，见 [HTTP 与会话](http.md)。

详情可用 `createBookDetail` 校验必填字段，书单用 `bookList`，分页目录用 `chapterPages`。App 适配层负责序列化。站点选择器、字段、目录回退和特殊请求由书源定义。

## 使用 App 能力

用 `bookIntro` 构造简介，`chapterTag` 生成目录副标题。要让读者点击章末按钮打开评论半屏，参照[展示与交互](ui.md)中的 `ctx.browser.sheet` 示例。

- `ctx.browser.open({ url, mimeType? })` 交给系统打开。`start({ url, title, headers?, intercept? })` 启动前台浏览器。`load({ url, script?, html?, body?, headers?, capture? })` 加载 WebView，可按地址或源码捕获。启用拦截时，在 `operations.shouldAllowNavigation(ctx, { url })` 返回是否放行。
- `ctx.cache.get/set/remove` 访问源内字符串存储。表单登录在 `login` 中通过 `await ctx.cache.getLoginInfo()` 读取输入。空值为 `null`，其他 JSON 值由书源校验字段。`ctx.cookie.get/set/remove` 按 URL 操作 Cookie，`getCookie/setCookie` 可指定名称。离线测试可向 `createRuntime` 注入所需服务，未注入的能力报告 `unsupported`。
- `getSearchFilter`、`getDiscoveryFilter` 返回筛选页 URL、Base64 HTML 的 data URL 或空串。发现项用 `kind` 区分分组标题、列表、脚本和 WebView。普通分类可用 `findGroup` 生成，网页项可用 `intercept` 联动导航回调。
- 简介可传纯文本或 `{ html }`。封面和 `contentImage()` 共用 `{ url, headers?, js?, imageDecode? }`，正文的换行由源决定。图片附加选项由库序列化为标准 JSON，可与 Base64 图片共用。普通 URL 携带选项时将逗号编码为 `%2C`。启用 `imageDecode` 需实现 `decryptImage(ctx, { url, imageBase64 })` 并返回 `Uint8Array`。

实际 HTML 的离线验证覆盖回调和原生参数。发现下拉等控件、表单 `select`、购买、朗读及事件的作者接口仍待 App 证据确认。图片布局、段评及点击行为需在目标 App 中验证。

## 构建与离线验证

```sh
pnpm exec tsc -p tsconfig.json
pnpm exec qysg build
```

构建默认写入项目的 `dist/`。例如，从其他目录运行 `qysg --project ./my-sources build` 会生成 `./my-sources/dist/`。其中 `html/demo.html` 是书源页面，`json/demo.json` 是单源订阅，`json/all.json` 是合集，部署地址由 `baseUrl` 决定。构建会替换整个输出目录，显式 `--outdir` 的相对路径从调用目录解析，请使用专用目录。

准备好源测试和场景后，按[离线验证手册](offline-verification.md#检查结果)检查生成的 App 出口。全部选项见 `pnpm exec qysg source help`。
