# qysg

`@oevery/qysg-source-kit` 是轻悦时光的 TypeScript 书源开发库。作者用 `defineSource` 实现搜索、详情、目录或正文操作，库提供请求上下文、HTML 解析、展示组件和 App 桥接。`qysg build` 将书源打包为 App 可加载的 HTML，并生成可导入的 JSON 订阅。

**[用 source-kit 编写第一个书源](source-kit/README.md)** · [跑通离线示例](skills/qysg-source-authoring/references/getting-started.md#跑通离线示例) · [HTTP 与会话](skills/qysg-source-authoring/references/http.md) · [展示与交互](skills/qysg-source-authoring/references/ui.md) · [查看四个示例及订阅地址](sources/README.md)

## 开发本仓库

使用 Node.js 24 和 pnpm 11.4.0，在仓库根目录运行：

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm build
```

`source-kit/` 是可独立打包的库。`sources/` 通过相同的公共 API 实现四个站点，根目录构建会将示例合集写入 `dist/json/all.json`，每个书源的页面写入 `dist/html/`。

在仓库根目录执行 `mise exec -- node source-kit/playground/build.mjs`，打开 `source-kit/playground/dist/preview.html` 预览组件、查询和页面模板。将同目录的 `qysg-ui-v4.json` 导入轻悦可测试真实桥接。两个产物共用[离线示例](source-kit/playground/pages/uiprobe.ts)，书单来自本地模拟数据。示例的“翻页重试”会在首次加载第二页时模拟失败。

修改库时可从[模块导航](CONTEXT.md)找到实现和契约。新增或修复仓内书源见[示例维护说明](sources/README.md#维护示例)。

[书源开发 Skill 和作者手册](skills/qysg-source-authoring/SKILL.md)在仓库根 `skills/` 维护。`pnpm pack` 从这里复制到 `source-kit/skills/` 随包分发。

## 自动交付

| 目标 | 触发条件 | 交付内容 |
| --- | --- | --- |
| [日常 CI 与示例站点部署](.github/workflows/ci.yml) | 每次推送 `main`，或手动运行 | 按[项目配置](.github/xova.json)执行 lint、两套类型检查及全量测试，通过后构建四源 `dist/`。部署时再次核对 `main` 的分支头，只上传本次运行中该提交的产物到 Cloudflare Pages |
| [核心包发布](.github/workflows/publish-source-kit.yml) | 推送 `source-kit@<version>` 标签 | 复用标签所指提交的完整检查，查不到合格结果时按同一配置补跑。通过后编译核心包、验证并发布同一份 tarball，再用该版本的 changelog 创建 GitHub Release |

### 本地试用候选包

在仓库根目录运行 `pnpm --dir source-kit pack --pack-destination "$(mktemp -d)"`。切换到外部作者项目，将命令输出的 `.tgz` 绝对路径作为 `pnpm add` 的参数，然后按[作者指南](source-kit/README.md#安装与配置)安装验证工具并配置书源。

### 发布与部署

**准备版本。** 在工作区干净且跟踪远端的 `main` 上指定目标版本，预览[变更日志](source-kit/CHANGELOG.md)。以 `0.2.0` 为例：

```sh
pnpm --dir source-kit exec release-it 0.2.0 --ci --dry-run
```

核对版本与说明后，去掉 `--dry-run` 执行。release-it 更新子包版本和 changelog，提交并推送 `source-kit@<version>` 标签与提交。稳定版使用 `latest`，预发行版使用 `next`。

**npm 发布授权。** `@oevery/qysg-source-kit` 的 Trusted Publisher 绑定 `oevery/qysg` 仓库的 `publish-source-kit.yml` 工作流和 `npm-publish` 环境，允许直接发布。

**Pages 初始化。** 在 GitHub 的 `cloudflare-pages` 环境中配置 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN`，令牌需要目标账户的 Cloudflare Pages 写权限。工作流使用已有的 `qysg` Pages 项目，生产分支应为 `main`。若项目已启用 Cloudflare Git 自动构建，切换到 Actions 时在 Pages 中关闭对应生产分支的自动部署，避免同一提交部署两次。
