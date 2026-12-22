# source-kit 运行时交互

App 安装器和本地运行器执行同一份书源定义，分别注入原生桥接或回放 transport。下图分别说明 App 操作、缓存点击、Node 回放和平台就绪事件。包边界与依赖见 [RSP 架构模型](../.rsp/architecture.json)，失败与兼容语义见[设计契约](../.rsp/specs/design.md)。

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

## 缓存正文与评论半屏

以 [alicesw 章评](../sources/src/alicesw/comments.ts)为例。[安装器](../source-kit/src/app/install.ts)在书源声明 `actions` 时注册 `qysgAction`。阅读器可直接复用缓存中的按钮，点击时由[运行时](../source-kit/src/core/runtime.ts)调用当前书源的同名处理器。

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
    S->>W: 校验参数后调用 browser.sheet
    W->>A: 请求章评第一页
    A-->>W: 评论列表
    opt 展开尚未加载的回复
        W->>A: 按评论 ID 请求回复
        A-->>W: 回复列表
    end
```

半屏脚本在独立的 WebView 中运行。书源负责构造页面，页面负责后续请求和渲染。[页面容器](../source-kit/src/ui/page.ts)提供主题，统一装配展示组件、表单和导航各自的样式。[评论页](../source-kit/src/ui/community.ts)用通用 `tabs` 组合面板，静态内容随文档生成，评论工具栏随面板生成，动态评论在面板首次展示时加载。嵌套 Tab 随父面板显示，评论页单独记录各主面板的滚动位置。[设置入口](../source-kit/src/ui/settings.ts)用同一套控件生成表单，通过 `startHtml` 等待回传，再交给[核心设置模块](../source-kit/src/core/settings.ts)提交。接入示例见[展示与交互](../skills/qysg-source-authoring/references/ui.md)。

## Node 离线回放

对应 [本地运行器](../source-kit/src/node/run.ts)。调用方先加载场景，再传给 `runSource`。运行器将版本 1 的操作名和位置参数映射为作者操作，回放 transport 使用内存里的场景响应。

`source replay` 直接从场景文件取得源和输入。`source run` 和单次录制先将作者操作名及具名输入转为版本 1 的参数。同一[配置加载器](../source-kit/src/node/config.ts)为构建与本地命令提供默认 UA。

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

`source verify` 另执行构建生成的 HTML，将 Node 回放结果按相同 App 协议序列化后比较。书源测试仍以独立预期核对解析结果。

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
