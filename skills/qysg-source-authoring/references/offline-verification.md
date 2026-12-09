# 离线回放与验证

以下命令从含 `qysg.config.ts` 的独立项目根目录运行。已有场景时，直接传文件即可。`replay` 从场景读取源 ID、操作和输入。

```sh
pnpm exec qysg source replay tests/fixtures/demo/content.scenario.json --details
```

需要显式指定输入时，`run` 使用与书源定义相同的操作名和 JSON 对象。提供 `--scenario` 时，显式输入须与清单一致。

```sh
pnpm exec qysg source run demo getContent '{"chapterId":"https://example.invalid/chapter/1"}' --scenario tests/fixtures/demo/content.scenario.json
```

版本 1 场景和执行报告继续使用 `content` 等操作名，场景参数仍为位置数组。回放按次序匹配请求，失败时从 `diagnostic.code`、`field`、`requestId` 定位。`scenario.input` 表示输入与清单不同，`scenario.requests` 表示请求序列不符。

回放始终离线。`source run --network` 和 `source record --network` 仅在站点与操作已有授权时使用。`qysg record <id>` 从 `tests/seeds/<id>.ts` 的默认导出读取批量联网录制种子。只填写已确认且需要录制的操作，使用具名输入，例如 `getContent: { chapterId }`，并用 `satisfies TestSeeds` 检查类型。种子仅供 Node 录制使用。

## 准备回归材料

只有页面文件时，可用 `pnpm exec qysg source import ./page.html --outdir ./candidate` 离线导入。候选进入正式回归前，先脱敏，并独立核对书名、链接、章节顺序或正文范围。保留历史材料和失败记录，未知的请求信息留空。仅有渲染 DOM 时，将其标为 DOM，回放仍需要按实际次序取得请求和响应。

需要冻结已整理的候选时，先用 `pnpm exec qysg source fixture ./candidate/sample.json --name content-example --preview` 核对，候选路径取自 import 的实际输出。材料齐全后去掉 `--preview` 写入正式目录。导入和录制的候选不默认提交。

## 检查结果

将目标测试放在 `tests/sources/demo.test.ts`，通过 `@oevery/qysg-source-kit/testing` 使用 `loadScenario` 和 `runSource`。将必需场景放在 `tests/fixtures/demo/`，缺失时让回归失败。

```sh
pnpm exec vitest run tests/sources/demo.test.ts
pnpm exec qysg source verify demo
```

`verify` 汇总类型、目标源测试、场景回放和实际生成 HTML 的 App 出口检查。`--scenario` 可缩小回放和对应出口的检查范围。需要完整实录和可执行的独立预期时，选定场景并加 `--require-evidence`。证据缺失返回 `incomplete`，核对不符返回 `failed`。在线站点状态和 App 实机体验按实际执行情况单独记录。
