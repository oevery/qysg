# 架构图阅读说明

[RSP 模型](../.rsp/architecture.json)提供模块结构、开发验证、构建交付及运行场景视图；[项目设计](../.rsp/specs/design.md)继续拥有稳定契约。

## 结构与交互

首次打开从“项目概览”开始：书源、共享核心、App 适配入口和 Node 执行入口展示双端共用解析能力的主线。概览复用实际入口及其关系，具体依据写在关系详情中；内部依赖、开发验证和交付分别在后续视图展开。已有视图链接仍进入指定视图。

“模块结构与依赖”表示源码职责和依赖，不因函数返回而添加反向代码依赖。“本地开发与证据验证”和“构建与交付”保留各自的工具与产物关系。

运行场景使用 RSP 4.2.0 的 `scenario`，参与者通过 `node` 引用原有模块，不复制模块身份和文档绑定。同一模块可以承担多个角色，例如本地运行器和回放 transport 均归属 `run`。结构视图通过关系类别和 `boundary: "exclude"` 限定阅读范围，运行场景只显示自身步骤。

结构关系的 `type` 用于分类，`label` 表达具体动作。场景步骤按数组顺序描述代表性的线性路径，使用 `call`、`return`、`event` 区分调用、返回和事件；返回通过 `replyTo` 关联前面的调用。Promise 返回与事件回调分别标注，不把普通返回解释成循环依赖，也不将线性路径当作完整的分支、循环或并发模型。

场景默认显示时序图，可切换协作图；调用为实线、返回为虚线、事件为点线。选择返回步骤可追溯对应调用，选择参与者可查看原模块文档。文档中的 Mermaid 可在 RSP 面板渲染，并保留源码；源码链接提供路径复制入口，不开放源码正文读取。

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

原生拒绝、无效响应、非 2xx 和解析失败沿调用链传播错误；全局出口记录安全诊断，并按操作返回既有兼容兜底。源操作通过上下文使用服务，不直接导入 App 或 Node。原生 handler 内部联网过程不由本仓库实现，本图不对其内部时序或实机可用性作承诺。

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

CookieJar 内部等待原生调用并捕获失败；ready 本身不等待该 Promise，不把其结果作为 isReady 的判据。图中只保留与就绪流程有关的调用，不为未消费的返回值补造业务交互。
