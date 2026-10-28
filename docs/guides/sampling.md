# Playwright MCP 采样

需要取得网页响应和独立页面观察时阅读本页；已有离线材料可直接从[书源教程](../../guide.md)开始。

项目通过 [.codex/config.toml](../../.codex/config.toml) 配置 `@playwright/mcp@0.0.83`，由 Codex 启动，使用已安装的 Chrome。它是可选开发工具，书源运行时、构建与离线命令不依赖 MCP。其他 Agent 宿主需要自行配置同一启动参数，不会自动读取 Codex 配置。

从仓库根目录打开已信任的项目，让宿主重新连接 MCP；必要时新建会话或重启客户端。配置文件存在不表示当前会话已经取得工具。`codex mcp get playwright --json` 可检查配置加载，实际应能调用 `browser_navigate`、`browser_network_requests`、`browser_network_request` 和 `browser_snapshot`。首次启动会通过 npx 下载固定版本到缓存；不修改项目依赖和锁文件，不自动下载浏览器。

默认启动可见的独立 Chrome 会话，不读取个人 Chrome 登录态，关闭后不保留本次登录态。自动命名文件写入 `tests/fixtures/imports/playwright/`；工具参数 `filename` 的相对路径则相对工作区根目录解析，不受 `--output-dir` 影响，应显式使用 `tests/fixtures/imports/<本次任务>/...`。这些目录由已有 .gitignore 忽略。配置关闭页面注册的额外 WebMCP 工具，不启用额外 devtools 能力；采样所需的网络和快照接口已包含在默认工具中。

每次只采集任务授权的站点、操作与页面，按以下顺序处理：

1. 用 `browser_navigate` 打开目标页面，按页面快照操作搜索、目录或章节。需要登录或验证码时，在该独立浏览器中交由人工完成，再继续；记录 `handoff` 与未取得材料。若需要跨会话复用登录态，另行配置本机资料目录或扩展连接，不把认证信息写入共享配置。
2. 用 `browser_network_requests` 查看本次导航后的请求序号；对入口及必要后续请求分别调用 `browser_network_request`，保存请求/响应头等详情，并用 `part="response-body"` 与 `filename` 单独保存响应体。详情文件可能含 Cookie、授权头或正文秘密，先留本地，整理脱敏后再导入。跨导航前及时保存，未捕获或读取失败的响应保持缺失。
3. 在运行被测源之前，用 `browser_snapshot` 保存可访问性观察，独立核对正文及边界并整理预期。快照仍需检查是否完整；截图、DOM 和快照与 HTTP 响应分别标记，不互相替代。保存的是浏览器暴露的响应内容，不承诺原始压缩线缆字节；文件编码按实际确认，不能只凭 HTTP charset 猜测。
4. 按[材料清单与 fixture 冻结](fixtures.md#agent-材料清单与-fixture-冻结)整理来源、时间、文件摘要、必要转换和独立预期，再执行 import、fixture 预览/冻结、回放及 `verify --require-evidence`。浏览器传输头与 App 请求契约不同的地方明确记录，不能从源执行结果反推请求指纹或预期。

接入验收需要实际调用 MCP，取得已知页面的入口和动态响应、响应体文件与页面快照；仅列出服务或请求不算通过。本地受控页面可以检查连接和导出链路，真实站点采样与 App 人工验收分别记录。登录态和人工验证码交接须在实际使用后才算验证，不由工具支持推断完成。

上游说明：[Playwright MCP](https://github.com/microsoft/playwright-mcp)、[Codex MCP](https://developers.openai.com/codex/mcp)。工具名称及参数以上述固定版本实际暴露的 schema 为准，升级时重新验证响应体导出和现有 evidence 流程。
