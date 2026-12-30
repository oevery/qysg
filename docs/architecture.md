# source-kit 运行时交互

App 安装器和本地运行器执行同一份书源定义，分别注入原生桥接或回放 transport。下图分别说明 App 操作、缓存点击、Node 回放和平台就绪事件。包边界与依赖见 [RSP 架构模型](../.rsp/architecture.json)，失败与兼容语义见[运行时契约](../.rsp/specs/runtime.md)。

## App 操作交互

对应 [App 安装器](../source-kit/src/app/install.ts)、[共享运行时](../source-kit/src/core/runtime.ts)、[HTTP 桥接](../source-kit/src/app/bridge.ts)和[原生调用封装](../source-kit/src/app/native.ts)。图示为一次成功的联网操作；源可以发起多次请求，纯本地操作也可以不请求网络。

```mermaid
sequenceDiagram
    participant A as App 调用方
    participant E as App 全局出口
    participant R as 运行时实例
    participant S as 源操作函数
    participant H as App HTTP 服务
    participant N as 原生 HTTP handler
    A->>E: 调用已注册源函数
    E->>R: execute(operation, input)
    R->>S: operation(ctx, input)
    S->>R: ctx.http / requestPage
    R->>H: transport.request(最终 URL、请求体)
    H->>N: callHandler(http, ...)
    N-->>H: Promise 返回原生响应
    H-->>R: 传输响应
    R-->>S: HttpResponse / 页面
    S-->>R: 解析结果
    R-->>E: 操作结果
    E-->>A: 协议结果
```

全局出口将 App 的位置参数映射为具名输入，并按操作序列化结果。浏览器、Cookie、Cache 也由安装器注入同一个上下文。简介和图片引用由[展示格式](../source-kit/src/app/output.ts)转换。原生拒绝、无效响应、非 2xx 或解析失败时，全局出口记录安全诊断并返回该操作的兜底值。

[Store](../source-kit/src/core/store.ts) 在同一安装实例内共享状态，持久化更新经宿主确认后发布。App Cache 让同键读写等待在途提交和条件补偿结束。[阅读票据](../sources/src/alicesw/ticket.ts)只在内存中按线路复用。书源收到明确拒票后先撤销对应票据，再合并同线路的补取，打开登录页时重置。详见[状态与并发](../.rsp/specs/runtime.md#状态与并发)。

## 缓存正文与评论半屏

以 [alicesw 章评](../sources/src/alicesw/pages/comments.tsx)为例。[安装器](../source-kit/src/app/install.ts)在书源声明 `actions` 时注册 `qysgAction`。阅读器可直接复用缓存中的按钮，点击时由[运行时](../source-kit/src/core/runtime.ts)调用当前书源的同名处理器。

```mermaid
sequenceDiagram
    participant R as App 阅读器
    participant S as 书源运行时
    participant W as 半屏 WebView
    participant A as 站点 API
    opt 正文未缓存
        R->>S: getContent
        S-->>R: 正文和带动作的章末按钮
    end
    R->>S: 点击按钮，调用 qysgAction
    S->>W: 校验参数后调用 ctx.page.sheet
    W->>A: 请求章评第一页
    A-->>W: 评论列表
    opt 展开尚未加载的回复
        W->>A: 按评论 ID 请求回复
        A-->>W: 回复列表
    end
```

[页面清单](../source-kit/src/vite/pages.ts)从主源入口解析 `pages`。开发模式按页面名生成导入和热更新回调。[工作台](../playground/vite.config.ts)通过公开的 `/vite` 入口读取两个消费项目，按需编译选中书源。预览目录按书源报告入口错误，构建仍严格校验。回放从对应项目的 fixture 清单选取场景，在所属项目执行。模拟器调用主源动作，在浏览器边界替代原生 handler 和站点响应。

[编译器](../source-kit/src/vite/compile.ts)按源把声明的 TSX 页面编译为一份独立脚本并内联样式。每次打开全屏或半屏时，[页面入口](../source-kit/src/ui/mount.tsx)将当前页面和独立运行时绑定。通过 `useSource()` 访问解析、缓存、请求和原生详情。主源持有操作注册和设置提交权。[评论页](../source-kit/src/ui/community.tsx)按需加载列表和回复。[设置入口](../source-kit/src/presentation/settings.ts)校验本次页面返回的草稿，再交给[核心设置模块](../source-kit/src/core/settings.ts)提交。接入示例见[独立页面](../skills/qysg-source-authoring/references/pages.md)和[控件、评论与设置](../skills/qysg-source-authoring/references/ui.md)。

以 [AliceSW 发现页](../sources/src/alicesw/pages/discover.tsx)为例，原生发现菜单直开指定面板，页面挂载时读取线路。作品榜使用 `BrowsePage`，作者榜通过 `PagedList` 渲染非书籍条目。选择作者后，`Drilldown` 在同一 WebView 显示作品列表，点击书籍时才调用原生详情。状态恢复与失败语义见[页面契约](../.rsp/specs/ui.md)。

[App 安装器](../source-kit/src/app/install.ts)在同一主源的回调间共享全屏占用状态。原生直开的发现页可以保留在详情下方，详情动作通过 `startBrowser` 打开的全屏列表则持续占用到原生返回。此时再次打开全屏会直接提示，详见[运行时契约](../.rsp/specs/runtime.md#失败预算与反馈)。

## Node 离线回放

对应 [本地运行器](../source-kit/src/node/run.ts)。调用方先加载场景，再传给 `replaySource`。运行器将版本 1 的操作名和位置参数映射为作者操作，回放 transport 使用内存里的场景响应。

`source replay` 直接从场景文件取得源和输入。[命令定义](../source-kit/src/node/cli-options.ts)同时用于帮助和选项校验。测试 API `runSource`、`source run` 和录制通过[操作输入](../source-kit/src/node/operation-input.ts)将具名输入转为版本 1 的参数，交由 `runOperation` 执行。同一[配置加载器](../source-kit/src/node/config.ts)为构建与本地命令提供默认 UA。

```mermaid
sequenceDiagram
    participant N as 本地运行器
    participant R as 运行时实例
    participant S as 源操作函数
    participant T as 预算封装与回放 transport
    N->>R: execute(operation, input)
    R->>S: operation(ctx, input)
    S->>R: ctx.http / requestPage
    R->>T: transport.request(最终 URL、请求体)
    T-->>R: 严格匹配后的录制响应
    R-->>S: 响应 / 页面
    S-->>R: 解析结果
    R-->>N: 操作结果
    Note over N: 检查 replay.finish 后形成 RunResult
```

未匹配请求、缺失响应、未消费响应、超时或取消不会回退联网。失败的 RunResult 不保留成功数据；取消或超时停止等待，不证明不合作的底层请求已中止。

`source verify` 另执行构建生成的 HTML，将 Node 回放结果按相同 App 协议序列化后比较。Node 使用同一构建的页面渲染器，两端分别核对独立预期。[`source check`](../source-kit/src/node/check.ts) 复用运行器，按列表、详情、目录和正文的标识检查同一本书。

只有静态页面时，[HTML 诊断](../source-kit/src/node/html.ts)直接使用共享解析器。需要观察完整请求链时，给回放或验证命令加 `--profile`，按场景查看 Node 的请求、DOM、正文和状态开销。示例见[离线验证](../skills/qysg-source-authoring/references/offline-verification.md)。

## 平台就绪回调

对应 [桥接 init](../source-kit/src/app/bridge.ts)。这是实际事件回调，独立于 HTTP 的 Promise 返回。

```mermaid
sequenceDiagram
    participant B as 桥接就绪监听器
    participant W as WebView 事件目标
    participant N as 原生就绪通知 handler
    alt 平台已就绪
        Note over B: 立即执行 ready
    else 等待平台就绪
        B->>W: 注册 once 监听器
        W->>B: flutterInAppWebViewPlatformReady 回调
    end
    Note over B: isReady 防重复并置为 true
    B->>N: callHandler(CookieJar, cookieJar)
```

`ready` 先设置 `isReady`，再发出 `CookieJar` 通知。通知异步完成，失败由桥接内部处理。
