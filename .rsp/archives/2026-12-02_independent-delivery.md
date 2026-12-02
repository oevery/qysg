---
kind: ops
summary: 核心包与示例站点通过独立工作流交付。
---

# Change: independent-delivery

## Proposal
核心包按版本发布，示例站点按生产分支更新。站点部署直接使用工作区内的库。

## Spec
### ADDED
- Requirement: 与包版本匹配的 `source-kit@<version>` 标签触发 npm 发布，发布成功后使用子包 changelog 中对应版本的说明创建 GitHub Release。影响站点产物的 `main` 推送触发 Pages 部署。

### Acceptance
#### Scenario: 单独更新站点
- GIVEN `sources` 为私有工作区
- WHEN 在 `main` 更新站点实现
- THEN 离线验证与构建通过后上传 `dist/`，无需发布 npm 版本。

## Design
本地 release-it 继承固定 SHA 的 Xova 预设，从 `source-kit/` 准备版本、说明和标签。CI 调用同一 SHA 的 `release.yml`，读取 `.github/xova.json`，用 pnpm 打包并通过 GitHub OIDC 发布。Pages 使用示例工作区锁定的 Wrangler，凭据仅传入部署步骤。

## Tasks
- [x] 实现两套触发条件并记录账号侧配置。
- [x] 接入子包版本准备、Xova 声明式发布和可单独执行的 tarball 验证。

## Verify
### Required
- [x] actionlint、lint、冻结锁文件安装及两套类型检查通过。
- [x] 临时标签通过 Xova 候选校验，pnpm 11.4.0 生成的 tarball 可加载作者入口、测试入口及 CLI，并通过原始摘要复核。
- [x] 隔离仓库通过固定 SHA 的 release 配置校验与首版说明检查。release-it 预览和本地递增均生成 `source-kit@0.1.1` 对应的说明，包含库与 Skill 的测试提交，过滤仅影响示例的提交；递增后的说明通过 Xova 校验。
- [x] 仅更新根 catalog 运行时依赖的 `fix:` 提交进入子包版本说明，单独修改 `sources/` 的 `fix:` 提交被过滤，生成的说明通过 Xova 校验。
- [x] 发包检查覆盖库及公共 CLI 回归。全量测试 257 项通过，0 失败、0 跳过，包含默认帮助与订阅署名一致性回归。根构建输出四源 HTML、单源 JSON 和合集。

### Optional
- [ ] 首次受权交付后核对 npm 来源证明、GitHub Release 与生产站点。

## Blockers
None
