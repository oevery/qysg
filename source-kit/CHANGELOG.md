# Changelog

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
