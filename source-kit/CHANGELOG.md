# Changelog

## [0.3.0](https://github.com/oevery/qysg/compare/source-kit%400.2.0...source-kit%400.3.0) (2026-12-30)

### ⚠ BREAKING CHANGES

* **source-kit:** 旧页面入口和挂载 API 已移除。自定义页面需安装 Preact 10，在主源 pages 中注册 TSX 组件并通过 ctx.page.open 打开，迁移步骤见 source-kit/MIGRATION.md。
* **source-kit:** 精简核心导出，让默认页面和自定义页面共用 UI 组件
* **source-kit:** 统一书源测试输入与 CLI 离线回放诊断

### Features

* **source-kit:** 优化书源订阅页面、链接导航与复制交互 ([4d21371](https://github.com/oevery/qysg/commit/4d2137129016629d405152c5dd7aa3d9f9a390d2))
* **source-kit:** 增加独立页面运行时、统一书库和 V4 离线探测包 ([cebc6e1](https://github.com/oevery/qysg/commit/cebc6e13557b0160003b4b19c2b12d15fee81139))
* **source-kit:** 增强书源验证与分页容错 ([4c6b273](https://github.com/oevery/qysg/commit/4c6b2737ffede68c3c10f102c0de430764114881))
* **source-kit:** 完善运行时兼容与异常反馈，新增发现设置并接入 alicesw 多线路 ([49939e0](https://github.com/oevery/qysg/commit/49939e0dbbac3891f642e61c087b9a120d64d916))
* **source-kit:** 支持单文件和目录书源入口，迁移 alicesw ([1668353](https://github.com/oevery/qysg/commit/1668353f56c04b071066391441a260ef6948af6e))
* **source-kit:** 支持按需解析、状态持久化与并发协调 ([f0dd113](https://github.com/oevery/qysg/commit/f0dd113ad0b2a079ab250c75dcbe6e395ef1c62f))
* **source-kit:** 支持无后缀书源地址并兼容本地预览 ([3378715](https://github.com/oevery/qysg/commit/337871518b2ceabc77f5a786659e19fff3e493a9))
* **source-kit:** 统一书源测试输入与 CLI 离线回放诊断 ([fd8b7fc](https://github.com/oevery/qysg/commit/fd8b7fcf9b31f842ba9c8eeb3937b755e0c27561))
* **source-kit:** 统一正文插图提取并支持 WebView 离线回放 ([cd0ce76](https://github.com/oevery/qysg/commit/cd0ce761fcb6d9a6b8027299257b05037ae66d73))
* **sources:** 升级疯情书库并统一发现页直开与全屏防重入保护 ([33874d6](https://github.com/oevery/qysg/commit/33874d60391c37751cb6b3d94c06c3e810a42ee8))
* 优化书源导入页面与项目展示，重构使用及贡献指南 ([3600150](https://github.com/oevery/qysg/commit/3600150eae2f1825e167083ae789fcfa89914bbf))
* 补全通用列表与页面组合能力并简化爱丽丝排行榜 ([7e61b92](https://github.com/oevery/qysg/commit/7e61b9201d6bdaf1805ca78a29898f128ecd4a99))
* 重构浏览组件并增强 PO18 和爱丽丝发现页 ([3249ee1](https://github.com/oevery/qysg/commit/3249ee14b3afaec477447dda502d0118b929109e))

### Bug Fixes

* **alicesw:** 直开三个发现页面，修复 Android 书评延迟与顶部留白 ([573c5cc](https://github.com/oevery/qysg/commit/573c5cc62befc5c3bba2944f5bcfc49f7c404694))
* **source-kit:** 修复半屏同源请求与全屏超时后的重复开页 ([ebc9a0d](https://github.com/oevery/qysg/commit/ebc9a0d6fcd9c4f238e6ac1e4457e4274f042afe))
* **source-kit:** 修正占位符替换与 POST 搜索模板分页行为 ([6d3fa35](https://github.com/oevery/qysg/commit/6d3fa358ac7c4197027bd29b658491aeb01c8315))
* **source-kit:** 兼容缺少 getRootNode 的主源 DOM 环境 ([6e413db](https://github.com/oevery/qysg/commit/6e413db11b1cd98a34448694a77bde10f2bb2ffb))
* **source-kit:** 提前显示书籍打开提示并持续至调用结束 ([4c685de](https://github.com/oevery/qysg/commit/4c685de231b5f5007157e5f7d6b2ae874bd75d75))

### Performance Improvements

* **source-kit:** 统一书源产物压缩并精简 WebView 脚本 ([f72afdd](https://github.com/oevery/qysg/commit/f72afdd235d16d7cded6f567f63cc6e729562c06))

### Code Refactoring

* **source-kit:** 精简核心导出，让默认页面和自定义页面共用 UI 组件 ([352c1aa](https://github.com/oevery/qysg/commit/352c1aaca3314b663d2486bc36aa5dcd154c3337))
* **source-kit:** 统一 Preact 页面声明与书源开发调试流程 ([5daef59](https://github.com/oevery/qysg/commit/5daef590d591f4b87208247456b1dff63fcf67a3))

## [0.2.0](https://github.com/oevery/qysg/compare/source-kit%400.1.0...source-kit%400.2.0) (2026-12-20)

### ⚠ BREAKING CHANGES

* **source-kit:** 作者操作名、参数、项目配置和 CLI 调用方式变更，迁移步骤见 source-kit/MIGRATION.md。

### Features

* **source-kit:** 增强书源展示与交互并适配新版 alicesw ([ae87b32](https://github.com/oevery/qysg/commit/ae87b323e3286914f8a7eefb92c7193459eeb6f8))
* **source-kit:** 对齐 0.2 书源作者接口与工具链 ([d7bf4ac](https://github.com/oevery/qysg/commit/d7bf4ac82b98ec60bbf2bcc182b5318f79cda428))
* **source-kit:** 统一 HTTP 与页面请求并适配新版 alicesw ([ba8d42b](https://github.com/oevery/qysg/commit/ba8d42ba7de033d046fba8d82c119bee174cfaac))
* **source-kit:** 补齐离线入门示例和验证失败定位 ([6eae814](https://github.com/oevery/qysg/commit/6eae81495d17766843a7d32c79c479865b2925e8))

### Performance Improvements

* **source-kit:** 构建时压缩书源页面样式 ([c7cc221](https://github.com/oevery/qysg/commit/c7cc22171dc9d81e560b3c70085895fefd4fe80d))

## 0.1.0

- 提供 `defineSource`、请求上下文与解析工具，供独立项目编写轻悦时光书源。
- 提供测试入口和 `qysg` 命令，用于生成书源、离线回放和构建 App 可导入的订阅。
