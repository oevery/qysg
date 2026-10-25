# qysg 项目导航

qysg 把 TypeScript 书源打包为供轻悦时光 App 加载的 HTML，以及用于导入的 JSON 索引。「书源」包含站点元数据和解析函数；「桥接」把 JS 调用交给 App 原生层；「fixture」是离线解析测试使用的网页快照。

## 实现入口

| 内容 | 归属 |
| --- | --- |
| 现有书源 | `sources/`：alicesw、69xku、po18x、fqsk |
| 元数据、返回模型、函数注册 | [utils/define.ts](utils/define.ts) |
| 原生桥接、HTTP、缓存、Cookie | [utils/bridge.ts](utils/bridge.ts)、[全局类型](types/global.d.ts) |
| DOM、解析、编码工具 | [utils/html.ts](utils/html.ts)、[utils/helpers.ts](utils/helpers.ts)、[utils/encoding.ts](utils/encoding.ts) |
| 新源生成与网页录制 | [scripts/new.ts](scripts/new.ts)、[scripts/record.ts](scripts/record.ts) |
| 打包、HTML 和索引模板 | [scripts/build.ts](scripts/build.ts)、[templates/html.ejs](templates/html.ejs)、[templates/json.ejs](templates/json.ejs) |
| 部署 URL、构建时区、默认元数据 | [qysg.config.ts](qysg.config.ts) |
| 测试与外部边界替身 | `tests/*.test.ts`、[tests/setup.ts](tests/setup.ts)、`tests/fixtures/<id>/` |

## 知识与工作入口

- [AGENTS.md](AGENTS.md)：操作命令、验证与授权边界、固定版本的 RSP Entry。
- [项目设计](.rsp/specs/design.md)：当前架构与需要保留的契约。
- [书源教程](guide.md)：创建书源的操作背景；部分历史描述以实际实现为准。
- [App 2.2.1023 规则](docs/reference/qysg-2.2.1023/书源规则说明.md)：版本化参考资料；同目录保留原始文本、参考 JS 与提取记录。
- [兼容性审查](docs/reviews/qysg-2.2.1023.md)：已有缺口、建议和验证范围，不代表这些建议已经实现。
- `.rsp/changes/`：开放工作，使用固定版本 CLI 的 `status` 查询；接入工作 WorkRef 为 `project-setup`。

参考资料说明 App 文档中的能力；仓库实现与测试说明当前覆盖范围。两者冲突时保留差异并核实，不把参考示例直接当作本项目已实现的契约。
