# source-kit 运行时交互

App 安装器和本地运行器执行同一份书源定义，分别注入原生桥接或回放 transport。以下三张图追踪一次 App 操作、一次 Node 回放和平台就绪事件。包边界与依赖见 [RSP 架构模型](../.rsp/architecture.json)，失败与兼容语义见[设计契约](../.rsp/specs/design.md)。

## App 操作交互

对应 [App 安装器](../source-kit/src/app/install.ts)、[共享运行时](../source-kit/src/source-kit/runtime.ts)、[HTTP 桥接](../source-kit/src/app/bridge.ts)和[原生调用封装](../source-kit/src/app/native.ts)。图示为一次成功的联网操作；源可以发起多次请求，纯本地操作也可以不请求网络。

```mermaid
sequenceDiagram
    participant A as App 调用方
    participant E as App 全局出口
    participant R as 运行时实例
    participant S as 源操作函数
    participant H as App HTTP 服务
    participant N as 原生 HTTP handler
    A->>E: 调用已注册源函数
    E->>R: execute(operation, args)
    R->>S: operations(ctx, args)
    S->>R: ctx.http / requestPage
    R->>H: transport.request
    H->>N: callHandler(http, ...)
    N-->>H: Promise 返回原生响应
    H-->>R: HttpResponse
    R-->>S: 经检查的响应 / 页面
    S-->>R: 解析结果
    R-->>E: 操作结果
    E-->>A: 协议结果
```

原生拒绝、无效响应、非 2xx 或解析失败时，错误传回全局出口，由出口记录安全诊断并返回该操作的兼容兜底值。

## Node 离线回放

对应 [本地运行器](../source-kit/src/node/run.ts)。调用方先加载场景，再传给 runSource；回放 transport 使用内存中的场景响应，不由源读取 fixture 文件。

```mermaid
sequenceDiagram
    participant N as 本地运行器
    participant R as 运行时实例
    participant S as 源操作函数
    participant T as 预算封装与回放 transport
    N->>R: execute(operation, args)
    R->>S: operations(ctx, args)
    S->>R: ctx.http / requestPage
    R->>T: transport.request
    T-->>R: 严格匹配后的录制响应
    R-->>S: 响应 / 页面
    S-->>R: 解析结果
    R-->>N: 操作结果
    Note over N: 检查 replay.finish 后形成 RunResult
```

未匹配请求、缺失响应、未消费响应、超时或取消不会回退联网。失败的 RunResult 不保留成功数据；取消或超时停止等待，不证明不合作的底层请求已中止。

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
