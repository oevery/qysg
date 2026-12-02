# 架构图阅读说明

[RSP 模型](../.rsp/architecture.json)的「项目概览」展示 App 和 Node 如何共用同一份书源与运行时。「模块结构与依赖」用于查导入关系，「构建与交付」用于查 HTML、JSON 和托管边界。[项目设计](../.rsp/specs/design.md)记录各模块的契约。

## 结构与交互

「本地开发与验证」可沿两个入口阅读。调试已有书源时，从 `run` 看它如何调用源操作、消费已有 fixture。需要核对构建后的 App 出口时，从 `verify` 看它如何组合回放、独立预期和隔离构建。浏览器采样和 fixture 冻结仅在材料不足或需要建立新回归时使用，具体步骤见[书源教程](../guide.md)。

下面三个运行场景分别展示 App 调用、Node 回放和 WebView 就绪通知。图中的返回箭头对应调用结果，WebView 事件箭头表示平台主动触发回调。

## App 操作交互

对应 [App 安装器](../src/app/install.ts)、[共享运行时](../src/source-kit/runtime.ts)、[HTTP 桥接](../src/app/bridge.ts)和[原生调用封装](../src/app/native.ts)。图示为一次成功的联网操作；源可以发起多次请求，纯本地操作也可以不请求网络。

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

对应 [本地运行器](../src/node/run.ts)。调用方先加载场景，再传给 runSource；回放 transport 使用内存中的场景响应，不由源读取 fixture 文件。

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

对应 [桥接 init](../src/app/bridge.ts)。这是实际事件回调，独立于 HTTP 的 Promise 返回。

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
