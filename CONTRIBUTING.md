# 参与 qysg 开发

修改本仓库时，从根目录运行以下命令。独立开发书源可直接使用 [Source Kit](source-kit/README.md)。

## 准备环境

使用 Node.js 24 和 pnpm 11.4.0，按锁文件安装依赖。

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
```

`pnpm check` 和 CI 依次运行 lint、类型检查和离线测试。`pnpm build` 会替换根目录的 `dist/`，生成书源导入首页、`html/` 下的书源页面和 `json/` 下的单源及合集导入文件。

## 修改书源

从[示例书源](sources/README.md)查找站点入口、回归约定、生成骨架和单源测试命令。开发时按[书源作者手册](skills/qysg-source-authoring/SKILL.md)选择对应任务。

优先使用已有离线响应复现问题。需要新增样本时，参照[站点采样](docs/guides/sampling.md)和[回归材料](docs/guides/fixtures.md)准备脱敏响应与独立预期。

## 调试页面

运行 `pnpm dev`，在 Playground 选择书源和动作。修改页面或桥接后，运行 `pnpm test:browser`，用本机 Chrome 复查。具体操作与实机验收范围见 [Playground 指南](docs/guides/playground.md)。

首页的功能图使用 Playground 实际页面和虚构的离线数据。更新截图时保留 [docs/assets/](docs/assets/) 中的文件名，根 README 和 SDK 共用素材。[仓库分享图](docs/assets/social-preview.png)用于 GitHub Social Preview。

## 维护 Source Kit

从[模块导航](CONTEXT.md)定位实现，对照[设计契约](.rsp/specs/design.md)和[运行时交互图](docs/architecture.md)检查受影响的入口。

| 任务 | 根目录命令 |
| --- | --- |
| 编译 SDK | `pnpm build:kit` |
| 检查运行时、书源与页面 | `pnpm typecheck:runtime` |
| 检查 Node 工具、配置与测试 | `pnpm typecheck:tools` |
| 运行全部类型检查 | `pnpm typecheck` |
| 单独运行静态检查或离线测试 | `pnpm lint` 或 `pnpm test` |

根 `tsconfig.json` 通过项目引用关联运行时和工具配置。修改公共能力或跨源行为后运行 `pnpm check`。涉及桥接、注册、模板或构建时，再运行 `pnpm build`，核对书源数量和 HTML、JSON 产物。

## 维护作者手册与交付

编辑 [qysg-source-authoring](skills/qysg-source-authoring/SKILL.md) 及同目录的手册和示例。打包时会自动复制到 SDK。要在其他项目试用 `main` 上的开发版 Skill，可运行以下命令。

```sh
npx skills add oevery/qysg --skill qysg-source-authoring
```

候选包验证、示例站点部署和 npm 发布见[交付指南](docs/guides/release.md)。
