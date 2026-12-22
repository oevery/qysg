---
kind: "feature"
summary: "支持无后缀书源地址，保留本地文件预览"
---

# Change: clean-urls

## Proposal

消除示例站点加载书源与首页往返时的 308 跳转，兼顾普通静态托管和本地文件预览。范围限于地址生成与导航。

## Spec

### ADDED

- Requirement: `cleanUrls` 为可选布尔值，默认关闭。开启时，单源和合集 JSON 的 `html` 字段及首页入口省略 .html，返回首页指向上级目录。沿用现有 JSON 地址和磁盘文件名。

### Acceptance

#### Scenario: 同一份产物用于部署和本地预览

- GIVEN 启用 `cleanUrls`，托管地址包含路径前缀
- WHEN 在站点和本地文件中分别从首页进入书源并返回
- THEN 站内导航保留前缀，本地导航使用实际文件名，两种方式复制的订阅地址均指向发布站点。

## Design

构建与候选校验共用[发布路径规则](../specs/design.md#构建与输出)。HTML 默认提供托管链接，仅在 `file:` 下切换为本地文件名。示例项目对 `qysg.pages.dev` 启用无后缀路径。

## Tasks

- [x] 增加配置、示例和说明，统一订阅与页面导航。
- [x] 验证默认行为、托管路径与本地预览。

## Verify

### Required

- [x] 离线测试、两套类型检查及修改文件 ESLint。
- [x] 构建四源并核对单源、合集与磁盘文件。
- [x] 浏览器检查本地文件、普通静态服务和带前缀的无后缀路径往返。

### Optional

- [ ] 部署后核对新订阅和 App 实机加载。

## Blockers

None
