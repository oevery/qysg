# 示例书源

四个示例直接放在 `sources/src/<id>.ts`，均通过 `@oevery/qysg-source-kit` 定义。想在自己的仓库开发书源，可从[核心包快速开始](../source-kit/README.md)入手。

## 订阅与实现

将[书源合集](https://qysg.pages.dev/json/all.json)或单源 JSON 链接粘贴到轻悦时光的「书源管理 → 网络导入」。

| 站点 | 实现中的例子 | 单源订阅 |
| --- | --- | --- |
| [爱丽丝书屋](https://www.alicesw.com) | [JSON API、会话与发现缓存](src/alicesw.ts) | [alicesw.json](https://qysg.pages.dev/json/alicesw.json) |
| [69库](https://www.69xku.com) | [表单搜索及 Base64 正文解码](src/69xku.ts) | [69xku.json](https://qysg.pages.dev/json/69xku.json) |
| [PO18脸红心跳](https://wap.po18x.vip) | [目录分页、去重与循环检查](src/po18x.ts) | [po18x.json](https://qysg.pages.dev/json/po18x.json) |
| [疯情书库](https://aabook.xyz) | [静态正文和两次请求的动态正文](src/fqsk.ts) | [fqsk.json](https://qysg.pages.dev/json/fqsk.json) |

### 站点回归约定

- `alicesw` 登录用当前用户接口判断，401 返回 `false`。实例内最多缓存 256 对书号与内部 ID，发现导航按源、语言和种类缓存 30 分钟。失效或缓存不可用时重新请求，取消、预算和超时继续传播。
- `69xku` 兼容静态正文和已确认的 Base64 UTF-8 数据格式，编码无效或正文为空应失败。`fqsk` 在动态正文中移除 `aria-hidden="true"` 子树，并检查已知的加载或受限页面，正常叙述中出现提示词仍可阅读。
- `po18x` 按章节地址去重并保持连续索引，目录翻页循环、超出页数预算或后续页请求失败时报告失败。

## 维护示例

以下命令均从 **qysg 仓库根目录** 运行。修复已有书源时，先用现有回归复现，再修改对应的 operation。例如：

```sh
pnpm exec vitest run sources/tests/sources/fqsk.test.ts
```

新增站点时生成 `sources/src/demo.ts`，按实际页面替换骨架中的 `implementation.todo`。可先加 `--preview` 查看生成内容。

```sh
pnpm --silent source new demo --name 示例 --url https://example.invalid --no-find
```

用同一本书串起新站的搜索、详情、目录和正文。增量更新只检查受影响的操作。已有材料不足时才用 [Chrome DevTools CLI 采样](../docs/guides/sampling.md)，需要保留新回归时才[固定 fixture](../docs/guides/fixtures.md)。写断言前先独立确认书名、链接、章节顺序或正文边界。

## 测试与验证

源测试位于 `sources/tests/sources/<id>.test.ts`。新源和整站改版还需至少一个离线场景，默认读取 `sources/tests/fixtures/<id>/*.scenario.json`。需要诊断具体请求或核对生成后的 App 出口时，例如：

```sh
pnpm --silent source run fqsk info '["https://aabook.xyz/book-6580.html"]' --scenario sources/tests/fixtures/fqsk/info.scenario.json
pnpm --silent source verify fqsk
```

`run` 默认输出摘要，可用 `--details` 查看解析结果。失败时从 `diagnostic.code`、`field` 和 `requestId` 找到对应响应。`verify` 汇总类型检查、目标测试、回放和隔离构建后的 App 检查。结果和退出码见[验证契约](../.rsp/specs/design.md#开发命令与验证)。各站点的独立断言和采集范围见[正式回归清单](../docs/guides/fixtures.md#正式真实-fixture-与默认回归)。

构建运行 `pnpm build`。自行托管时，在[示例项目配置](qysg.config.ts)设置 `BASE_URL`，再部署生成的根目录 `dist/`。
