# 书源作者入门

## 安装与配置

使用 Node.js 24，在自己的 ESM 项目（`package.json` 设置 `"type": "module"`）中安装已发布的库和验证工具。

```sh
pnpm add @oevery/qysg-source-kit
pnpm add -D typescript@6.0.3 vitest@5.1.2
```

试用开发版本时，见仓库的[本地安装说明](https://github.com/oevery/qysg/blob/main/docs/guides/release.md#本地试用候选包)。

**esbuild 安装脚本**用于检查当前平台的构建工具。

- **npm** 提示 `install-scripts` 时，若安装和构建正常，可直接继续。用 `npm install-scripts ls` 查看脚本，确认信任后可运行 `npm install-scripts approve esbuild`。
- **pnpm 11** 报告 `ERR_PNPM_IGNORED_BUILDS` 并列出 `esbuild` 时，运行 `pnpm approve-builds`，选中 `esbuild`。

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
  sourceDefaults: { author: '示例作者' },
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

以[示例入口](../examples/offline/src/demo.ts)为起点，按实际响应修改操作。示例的 `getContent` 读取 `article`，正文来自 `chapterId` 对应页面。详情、目录和列表的标识传递见[内容解析](parsing.md)。

## 构建与离线验证

```sh
pnpm exec tsc -p tsconfig.json
pnpm exec qysg build
```

构建默认写入项目的 `dist/`。例如，从其他目录运行 `qysg --project ./my-sources build` 会生成 `./my-sources/dist/`。其中 `html/demo.html` 是书源页面，`json/demo.json` 是单源订阅，`json/all.json` 是合集，部署地址由 `baseUrl` 决定。构建会替换整个输出目录，显式 `--outdir` 的相对路径从调用目录解析，请使用专用目录。

准备好源测试和场景后，按[离线验证手册](offline-verification.md#检查结果)检查生成的 App 出口。用 `pnpm exec qysg source help` 查命令和作者操作。给具体命令加 `--help` 可只看它的用法、必填项和选项类型，例如 `pnpm exec qysg source verify --help` 或 `pnpm exec qysg html query --help`。

## 下一步

请求与登录态见 [HTTP 与会话](http.md)。在 App 的发现菜单添加入口见[原生展示](presentation.md#发现菜单与设置)。需要自己的交互界面时，先[注册独立页面](pages.md)，再选[浏览模板或通用列表](browse.md)。
