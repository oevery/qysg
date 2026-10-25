# Project Design: qysg

## Purpose
为轻悦时光 App 工程化维护书源：使用 TypeScript 定义站点元数据和解析函数，生成独立 HTML 及 JSON 导入索引。消费者是维护书源的开发者和加载产物的 App WebView。

## Boundaries
- 仓库负责书源解析、共享 DOM/编码工具、JS 到原生桥接封装、静态产物构建和离线测试。
- App 负责原生 handler、网络执行、WebView、登录交互及阅读界面；站点负责在线内容与页面结构。仓库的 mock 或 fixture 不证明这些外部系统当前可用。
- 构建结果位于 `dist/`；托管发布是独立操作，不由构建成功自动触发。
- App 新增能力、筛选和事件等兼容性缺口以[既有审查](../../docs/reviews/qysg-2.2.1023.md)为背景，尚未实现的建议不属于当前支持承诺。

## Contracts
- 每个 `sources/*.ts` 默认导出 `defineSource()` 返回的配置，元数据 `id` 用于 HTML 和 JSON 文件名，必须保持唯一并与对应源一致。
- `defineSource()` 在有 `window` 的环境中注册 `SOURCE_FUNCTIONS` 所列的已实现函数；Node 构建环境仅返回配置。修改可调用能力时同步检查类型与注册列表。
- 搜索、详情、目录、发现等函数按 `utils/define.ts` 的类型向 App 返回 JSON 字符串；正文返回内容字符串。不能把返回字符串擅自改成对象。
- 原生 handler 名称、参数次序及序列化由 `utils/bridge.ts` 承担。项目公开方法名与 App 参考 JS 可以不同，调用原生边界时仍须遵守对应契约。
- 构建通过 `defu` 合并源元数据与默认值，以 esbuild 输出 ES2017 JS，注入桥接和书源代码后用 EJS 生成 HTML。JSON 引用 `BASE_URL` 下对应 HTML；测试种子不属于发布元数据。
- 输出包括每个成功构建源的 `dist/html/<id>.html`、`dist/json/<id>.json` 以及 `dist/json/all.json`。当前构建会收集单源失败并继续生成成功源，因此验收必须核对完整性。

## Structure
- `sources/` 拥有各站点解析规则，依赖共享工具与 App 全局桥接；公共模型及函数注册由 `utils/define.ts` 统一维护。
- `utils/bridge.ts` 实现运行时边界，`types/global.d.ts` 暴露其类型；`tests/setup.ts` 为外部边界提供替身。
- `scripts/` 拥有开发与构建工具，`templates/` 拥有发布格式，`qysg.config.ts` 拥有公共构建配置。
- `tests/fixtures/` 存放网页样本；`docs/reference/` 保留版本化上游资料，`docs/reviews/` 保留评估结论，RSP Specs 记录本项目稳定事实。具体导航见 [CONTEXT.md](../../CONTEXT.md)。

## Constraints
- 项目开发环境统一使用 Node.js 24、包清单固定的 pnpm 与现有锁文件；产物执行环境为 App WebView，不向书源运行时代码引入 Node 专属能力。
- 现有解析工具替代默认 jQuery 依赖；新增外部脚本应有明确消费需求。
- 录制器会联网并更新 fixture，离线测试只消费已保存样本。缺失种子或样本会使现有测试跳过，须明确报告。
- `dist/` 是可重建产物；构建会清空该目录。依赖、构建、离线测试、在线源验证和 App 验收各自证明不同边界。
