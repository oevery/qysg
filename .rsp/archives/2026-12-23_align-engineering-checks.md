---
kind: "refactor"
---

# Change: align-engineering-checks

## Proposal
- Outcome: 本地与 CI 共用检查入口，覆盖 Preact、书源、运行时、工具与测试。
- Why: TSX 和新增模块缺少边界规则，部分测试未参与类型检查，运行时可见 Node 全局类型。
- Scope: ESLint、TypeScript、Vitest、提交检查、CI、存量诊断和检查契约。
- Non-goals: 发布、部署、站点行为变更与全局工具安装。

## Spec
### MODIFIED
- Requirement: 运行时和 Node 分域严格检查，普通书源与页面均通过公开入口消费 SDK。主源不加载 Preact、页面或 /ui 的运行时值。前台页面及其 pages/ 辅助模块允许 DOM，网络与原生调用默认通过 SDK 服务。alicesw 评论需保留 WebView 同源请求。开发和 CI 复用 pnpm check。

### Acceptance
#### Scenario: 编辑器与命令行诊断
- GIVEN TS 和 TSX、普通源与前台组件
- WHEN 引入越层依赖、Node 能力、条件 Hook 或缺失替代文本的图片
- THEN 对应检查给出定位，合法 DOM、原生适配和类型依赖可通过。

#### Scenario: 主源本地模块解析
- GIVEN 页面和普通业务模块，包含同名的 TS 和 TSX
- WHEN 主源使用无扩展名、显式扩展名、.js 或 .jsx 路径引用模块
- THEN 按 TypeScript 实际解析目标限制页面值导入，允许业务模块和纯类型引用。

#### Scenario: 完整检查
- GIVEN 项目新增工具、页面或测试
- WHEN 运行 pnpm check
- THEN 两项 strict 检查覆盖源码、配置和测试，离线测试发现 TS 和 TSX，Chrome 仍可单独执行。

## Design
- Approach: 复用 Antfu 平铺规则与项目分层，共享边界配置。保持 runtime 和 tools 命令及单源验证契约。
- Boundaries: 保留独立消费配置，测试和构建配置使用 Node 类型，运行时使用浏览器类型。修复存量诊断并保留类型负例。
- 静态导入、转导出、字面量动态导入和内联类型引用按解析后的模块归属检查。根配置引用运行时和工具项目，SDK 声明构建直接使用工具配置。

## Tasks
- [x] 对齐主源本地导入的扩展名解析，补齐页面和普通业务模块回归
- [x] 区分主源、前台和 SDK 各层的导入、宿主和 Hooks 权限
- [x] 对齐编辑器、独立项目与两套 strict 检查，验证文件归属
- [x] 精简报告和清单读取，验证桥接序列化及工程边界，更新开发契约

## Verify
### Required
- Automated:
  - [x] ESLint 扩展名及同名文件正反例、运行时隔离、tsserver 项目归属和类型负例
  - [x] pnpm check、浏览器回归、四源构建及离线单源验证
  - [x] SDK 打包消费、锁文件及 RSP 检查

### Conclusions
- `pnpm check` 通过 ESLint、两套 strict 检查及 25 个文件的 443 项离线测试，失败和跳过各 0。主源按 TypeScript Bundler 解析结果拦截 TSX 页面值导入。同名文件并存时，.js 和无扩展名引用放行 .ts，.jsx 引用拦截 .tsx。
- tsserver 检查 13 个代表文件。运行时拒绝 setImmediate 和 Promise.withResolvers，工具、配置与执行测试接受两者。独立 sources 与 playground 的 tsc 检查通过。
- Chrome 产物及工作台 6 项通过，失败和跳过各 0。四源 HTML、单源 JSON 与合集核对通过，冻结锁安装和 SDK 打包消费通过。
- 离线验证通过 alicesw 的 24 项测试和 7 个回放场景、uiprobe 的 1 项测试和 1 个回放场景，包含构建及 App 出口。联网采样和 App 实机验收未执行。

## Blockers
- none
