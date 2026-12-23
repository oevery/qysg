# qysg

`@oevery/qysg-source-kit` 是轻悦时光的 TypeScript 书源开发库。作者用 `defineSource` 实现搜索、详情、目录或正文操作，库提供请求上下文、HTML 解析、展示组件和 App 桥接。`qysg build` 将书源打包为 App 可加载的 HTML，并生成可导入的 JSON 订阅。

**[用 source-kit 编写第一个书源](source-kit/README.md)** · [跑通离线示例](skills/qysg-source-authoring/references/getting-started.md#跑通离线示例) · [HTTP 与会话](skills/qysg-source-authoring/references/http.md) · [展示与交互](skills/qysg-source-authoring/references/ui.md) · [查看四个示例及订阅地址](sources/README.md)

## 开发本仓库

使用 Node.js 24 和 pnpm 11.4.0，在仓库根目录运行：

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
```

`pnpm check` 与 CI 共用，依次运行 ESLint、两项严格类型检查和离线测试。根 `tsconfig.json` 为编辑器关联运行时和工具项目，完整类型检查运行 `pnpm typecheck`。开发时可单跑 `pnpm lint` 或 `pnpm test`。

`source-kit/` 是可独立打包的库。`sources/` 通过相同的公共 API 实现四个站点，根目录构建会将示例合集写入 `dist/json/all.json`，每个书源的页面写入 `dist/html/`。

### 调试页面

运行 `pnpm dev` 打开 [Playground](playground/index.html)。工作台从主源的 `pages` 自动发现页面。用 `pnpm --silent source inspect alicesw --json` 查看入口、页面、动作和操作。

1. 在「预览书源」选择 AliceSW 对应的站点。打开「书源设置」，更换线路后点「确认设置」，检查重新打开时的值和调用记录。
2. 选择「书评」或「章评」模拟半屏。切换正常、空列表和请求失败，检查分页与回复。点「页面输入」编辑 JSON，例如 `{"kind":"chapter","id":"202"}`。站点响应由[离线样本](playground/offline.js)提供。
3. 组件开发模式支持 TSX 热更新。主源或页面声明调整后点「重新编译」。切换「最终产物」可用交付编译器生成的内联脚本和样式复查同一入口。直接挂载适合自定义页面，验证动作和设置回传时使用主源入口。
4. 选择「离线场景」，点「回放场景」，查看 CLI 返回的请求摘要。场景列表按项目和书源过滤，缺少场景时禁用回放。遇到入口冲突、页面缺失或语法错误时，选择报错书源查看原因，修复后点「重新编译」。其他书源可继续调试。

选择「轻悦 UI 探测 V5」的「组件预览」，在「基础控件」试用原生搜索，在「内容展示」检查长书名、缺失字段和阅读进度，在「交互反馈」检查加载、重试、操作菜单和提示。进入「评论社区」查看五星书评、图片预览、长评和单层回复，切换「章评」验证全文折叠。顶部可调预览最大宽度和模拟主题，选「页面主题」恢复主源设置。工作台和离线预览共用 [UI 变量](source-kit/src/ui/styles/tokens.css)。

`pnpm build:probe` 生成离线预览 `playground/dist/preview.html` 和 `playground/dist/qysg-ui-v5.json`。导入 JSON 后可在轻悦验证原生交互。修改页面或桥接后运行 `pnpm test:browser`，用本机 Chrome 检查 V5 产物和真实书源工作台。使用 `pnpm build:kit` 单独构建 SDK。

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
