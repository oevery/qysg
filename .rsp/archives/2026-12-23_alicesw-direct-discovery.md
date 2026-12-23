---
kind: "fix"
summary: "爱丽丝三个发现入口直开内嵌页面，修复 Android 书评延迟和顶部留白"
---

# Change: alicesw-direct-discovery

## Proposal

让 Android 用户从爱丽丝的找书、作品榜、作者榜进入原生详情后可以即时查看书评，并去掉网页顶部和吸顶栏间的额外留白。范围限于页面直开、爱丽丝发现和公共顶部布局。

## Spec

### MODIFIED
- Requirement: [独立页面与发现](../specs/ui.md)支持从发现菜单直接打开已注册的内嵌页面。
  - 三个入口分别选中对应标签，沿用当前线路、原生详情和半屏书评。顶部保留设计间距，搜索筛选栏吸顶偏移只计导航高度，底部安全区继续生效。

### Acceptance
#### Scenario: 从发现进入书籍详情
- GIVEN 已导入爱丽丝书源并配置可用线路
- WHEN 点击任一发现入口，打开一本书再点击书评
- THEN App 直接打开对应 Base64 页面，列表点书调用 addbook，详情可直接展示半屏书评。

## Design

- 由运行时复用已声明页面渲染器生成 UTF-8 Base64 data URL，发现使用 type 1。三个入口各带一份页面，优先保留独立入口并实测大小。
- 直开页面按打开时的线路设置请求数据，保留原有设置、修复、原生快捷书单及已有动作调用方。沿用公共页面的 viewport-fit=cover，去掉顶部两处安全区补偿。

## Tasks

- [x] 实现页面 URL、三个发现入口及顶部布局，补充回归与作者契约。
- [x] 生成独立可导入的爱丽丝 JSON 并检查实际入口。

## Verify

### Required
- Automated:
  - [x] `pnpm check`、`pnpm test:browser`、`pnpm --silent source verify alicesw` 和 RSP 检查通过。
  - [x] 专用目录构建核对四源，`android-alicesw/dist/alicesw.json` 经 Chrome 模拟桥接验证三入口、切线、详情与半屏调用，滚动后吸顶间距为 0px。
### Optional
- Manual or environment:
  - [x] 用户反馈 Android 正式书源测试包使用正常。

## Blockers

- none
