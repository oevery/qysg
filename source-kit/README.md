# @oevery/qysg-source-kit

使用 TypeScript 编写轻悦时光书源。包入口提供 `defineSource`、解析函数与共享类型，`/testing` 提供离线场景回放工具，`qysg` 命令负责生成骨架、验证和构建。

## 安装与配置

使用 Node.js 24，在自己的 ESM 项目（`package.json` 设置 `"type": "module"`）中安装已发布的库和验证工具。

```sh
pnpm add @oevery/qysg-source-kit
pnpm add -D typescript@5.9.3 vitest@4.1.7
```

首发前或试用开发版本时，见仓库的[本地安装说明](https://github.com/oevery/qysg#本地试用候选包)。

如果 pnpm 11 安装时报告 `ERR_PNPM_IGNORED_BUILDS` 并列出 `esbuild`，运行 `pnpm approve-builds`，选中 `esbuild` 以允许其安装构建工具。

在项目根目录创建 `qysg.config.ts`。`BASE_URL` 是部署后提供 HTML 和 JSON 的地址，`HOMEPAGE` 用于 App 帮助。构建和回放均读取项目自己的默认 UA。

```ts
import type { ResolvedMeta } from '@oevery/qysg-source-kit'

export const BASE_URL = 'https://reader.example.invalid'
export const HOMEPAGE = 'https://author.example.invalid'
export const DEFAULT_UA = 'Example Reader'
export const TIMEZONE = 'Asia/Shanghai'
export const META_DEFAULTS: ResolvedMeta = {
  name: '',
  id: '',
  url: '',
  author: '示例作者',
  group: '',
  scripts: [],
  jquery: false,
  cookieJar: true,
  enabled: true,
  enabledFind: false,
  enabledHelp: true,
  enabledLogin: false,
}
```

在 `tsconfig.json` 中启用 `strict` 和 `noEmit`，选用 `target: "ES2022"` 和 `module: "NodeNext"`。

## 编写一个书源

从自己的项目根目录运行生成器，得到 `src/demo.ts`。生成的骨架展示可用操作，每个 `implementation.todo` 都需要用实际站点规则替换。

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
    async content(ctx, url) {
      const page = await ctx.fetchPage(url)
      return readContent(ctx, page, 'article')
    },
  },
})
```

`ctx` 提供当前操作的 HTTP、DOM 和诊断能力。实现详情或书单时返回模型，App 适配层负责序列化。可用 `createBook` 和 `bookList` 映射书籍，`chapterPages` 提取分页目录。站点选择器、字段和特殊请求由书源定义。

## 构建与离线验证

```sh
pnpm exec tsc -p tsconfig.json
pnpm exec qysg build
```

构建默认写入项目的 `dist/`。例如，从其他目录运行 `qysg --project ./my-sources build` 会生成 `./my-sources/dist/`。其中 `html/demo.html` 是书源页面，`json/demo.json` 是单源订阅，`json/all.json` 是合集，部署地址由 `BASE_URL` 决定。构建会替换整个输出目录；显式 `--outdir` 的相对路径从调用目录解析，请使用专用目录。

为目标操作编写 `tests/sources/demo.test.ts`，用独立确认的字段或正文作为预期。测试可从 `@oevery/qysg-source-kit/testing` 导入 `loadScenario` 和 `runSource`。有测试和离线场景后运行 `pnpm exec qysg source verify demo`，检查类型、目标测试、回放和生成 HTML 的 App 出口。默认读取 `tests/fixtures/demo/*.scenario.json`，也可用 `--scenario` 选择文件。全部选项见 `pnpm exec qysg source help`。
