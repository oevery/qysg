---
kind: "feature"
summary: "新增独立书源要撸小说，支持精选、找书、作者作品与阅读"
---

# Change: yaoluku-migration

## Proposal
使用独立 ID `yaoluku` 接入要撸小说，所有书籍、目录、章节和搜索均使用主站，移除前一书源及其地址兼容逻辑。

## Spec
### ADDED
- Requirement: 按[运行时](../specs/runtime.md)和[展示契约](../specs/ui.md)提供要撸小说的找书、精选、作者作品、详情与阅读。

### Acceptance
#### Scenario: 新书源导入
- GIVEN 用户导入 yaoluku.json
- WHEN 打开要撸小说并搜索书名
- THEN 书籍、目录和章节地址均指向 www.yaoluku.com，分节顺序与目录一致。

#### Scenario: 发现与阅读
- GIVEN 从发现页进入找书或精选
- WHEN 搜索、按分类和完本状态翻页或进入作者作品
- THEN 使用主站结果，支持打开原生详情、查看章节统计并阅读正文。

## Design
主源和独立页面共用主站请求和书单解析。仅在遇到站点同路径会话初始化响应时重试一次。目录只取完整列表，正文解析已确认的编码块。

## Tasks
- [x] 使用 yaoluku 独立入口和主站地址实现书源操作。
- [x] 接入找书、精选、作者和分类入口。
- [x] 同步回放、示例说明和验收包。

## Verify
### Required
- Automated:
  - [x] 单源回放与生成 HTML 覆盖搜索、详情、目录、正文和分类。
  - [x] 项目检查和构建通过，核对单源包与合集索引。
- Manual:
  - [x] 用户确认要撸小说单源包实机验收通过。
### Optional
- Manual or environment:
  - [x] Chrome 模拟原生桥接，在线验证精选、完本翻页、搜索、作者作品、详情、目录和正文。

### Conclusions
- 在线复测中目录请求收到同路径 403 后重试成功。网络曾出现间歇性 TLS 断连和响应超时。

## Blockers
None
