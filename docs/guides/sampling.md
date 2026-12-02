# 用 Chrome DevTools CLI 采样

已有材料能复现目标行为时，直接[编写书源并测试](../../sources/README.md#维护示例)。需要补采时，从仓库根目录用 Chrome DevTools CLI 操作本机 Chrome，只访问任务授权的站点和页面。

## 打开目标页面

以下示例在同一个 shell 中运行。`devtools` 通过 `npx` 调用 `chrome-devtools-mcp@1.14.0` 包中的 CLI；首次使用会下载到 npm 缓存，无需配置宿主 MCP。

```sh
devtools() { npx -y --package=chrome-devtools-mcp@1.14.0 -- chrome-devtools "$@"; }
devtools status
```

如果没有运行中的 CLI 会话，创建本次采样目录并启动专用 Chrome。`--headless=false` 打开可见窗口，方便点击或交给用户完成认证。需要复用本人已登录的 Chrome 时，在 Chrome 开启远程调试并同意连接，以 `--autoConnect` 代替 `--headless=false`。

```sh
mkdir -p sources/tests/fixtures/imports
sample_dir=$(mktemp -d "$PWD/sources/tests/fixtures/imports/capture-XXXXXX")
devtools start --headless=false --workspace="$sample_dir"
```

复用本任务的会话时，跳过上面的创建和启动命令，沿用原 `sample_dir`。如果换了 shell，将 `sample_dir` 设为该会话启动时传给 `--workspace` 的目录。后续响应、请求详情和快照各用新的文件名。若后台服务属于其他任务，等该任务结束后再启动。

需要打开新页面时运行：

```sh
devtools new_page 'https://example.com'  # 换成获准访问的页面
```

## 保存一次操作

在打开的页面执行目标操作，例如点击下一章，等正文出现。用 `new_page` 返回的页面 ID 列出请求，找到实际返回书单、目录或正文的 `reqid`。下面的 `2` 和 `7` 换成本次的 ID。

```sh
devtools list_network_requests 2
devtools get_network_request 2 --reqid 7 \
  --responseFilePath "$sample_dir/chapter.network-response" > "$sample_dir/chapter.request.txt"
devtools take_snapshot 2 --filePath "$sample_dir/page.txt"
```

请求详情中的 `Saved to` 给出响应体的实际路径。以 `.network-response` 后缀导出，确认内容和文件编码后可原样改名为 `.html` 或 `.json`。多次请求的操作按顺序分别导出入口和必要后续响应，各用独立文件名。请求详情可能带凭据，仅在本地保存，进入正式 fixture 的材料先脱敏。

在运行书源前，从页面观察中独立确认相关书名、链接、章节顺序或正文边界。页面快照和响应分别保存；浏览器暴露的响应内容可能经过解码，文件编码按实际记录。遗漏的响应或未完成的认证保留为缺口。仅在需要长期回归时才进入[正式 fixture 流程](fixtures.md)。结束后可用 `devtools stop` 关闭本次专用会话。

[Chrome DevTools CLI 上游说明](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/cli.md)
