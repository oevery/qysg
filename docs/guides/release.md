# 核心包发布与示例部署

## 触发条件

| 目标 | 触发条件 | 交付内容 |
| --- | --- | --- |
| [日常 CI 与示例站点部署](../../.github/workflows/ci.yml) | 每次推送 `main`，或手动运行 | 按[项目配置](../../.github/xova.json)执行 lint、两套类型检查及全量测试，通过后构建四源 `dist/`。部署时再次核对 `main` 的分支头，只上传本次运行中该提交的产物到 Cloudflare Pages |
| [核心包发布](../../.github/workflows/publish-source-kit.yml) | 推送 `source-kit@<version>` 标签 | 复用标签所指提交的完整检查，查不到合格结果时按同一配置补跑。通过后编译核心包、验证并发布同一份 tarball，再用该版本的 changelog 创建 GitHub Release |

## 本地试用候选包

在仓库根目录运行 `pnpm --dir source-kit pack --pack-destination "$(mktemp -d)"`。切换到外部作者项目，将命令输出的 `.tgz` 绝对路径作为 `pnpm add` 的参数，然后按[作者指南](../../skills/qysg-source-authoring/references/getting-started.md#安装与配置)安装验证工具并配置书源。

`prepack` 构建 SDK 并将[作者 Skill](../../skills/qysg-source-authoring/SKILL.md)复制进包。仓内 `.agents/skills/qysg-source-authoring` 指向同一个维护目录。`source-kit/skills/` 中的副本由打包流程刷新。

从仓库根目录用刚生成的 tarball 核对手册、公开类型和 CLI 构建。将路径换成实际的绝对路径。

```sh
TARBALL=/absolute/path/to/package.tgz pnpm --dir source-kit test:pack
```

## 发布与部署

**准备版本。** 在工作区干净且跟踪远端的 `main` 上指定目标版本，预览[变更日志](../../source-kit/CHANGELOG.md)。将 `<version>` 替换为目标版本。

```sh
pnpm --dir source-kit exec release-it '<version>' --ci --dry-run
```

核对版本与说明后，去掉 `--dry-run` 执行。release-it 更新子包版本和 changelog，提交并推送 `source-kit@<version>` 标签与提交。稳定版使用 `latest`，预发行版使用 `next`。

**npm 发布授权。** `@oevery/qysg-source-kit` 的 Trusted Publisher 绑定 `oevery/qysg` 仓库的 `publish-source-kit.yml` 工作流和 `npm-publish` 环境，允许直接发布。

**Pages 初始化。** 在 GitHub 的 `cloudflare-pages` 环境中配置 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN`，令牌需要目标账户的 Cloudflare Pages 写权限。工作流使用已有的 `qysg` Pages 项目，生产分支应为 `main`。若项目已启用 Cloudflare Git 自动构建，切换到 Actions 时在 Pages 中关闭对应生产分支的自动部署，避免同一提交部署两次。
