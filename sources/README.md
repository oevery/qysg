# 示例书源

示例使用目录入口 `sources/src/<id>/index.ts`，均通过 `@oevery/qysg-source-kit` 定义。想在自己的仓库开发书源，可从[核心包快速开始](../source-kit/README.md)入手。

## 导入与实现

将[书源合集](https://qysg.pages.dev/json/all.json)或单源 JSON 链接粘贴到轻悦时光的「书源管理 → 网络导入」。

| 站点 | 能力与参考实现 | 单源导入链接 |
| --- | --- | --- |
| [Pixiv](https://www.pixiv.net) | [小说、漫画与插画频道](src/pixiv/pages/discover.tsx)、[发现、榜单与搜索](src/pixiv/discovery.ts)、[作者作品](src/pixiv/author.ts)、[系列目录与图片正文](src/pixiv/reader.ts)、[登录与图片请求](src/pixiv/api.ts) | [pixiv.json](https://qysg.pages.dev/json/pixiv.json) |
| [爱丽丝书屋](https://www.alicesw.com) | [JSON API 与 HTTP 图文正文](src/alicesw/index.ts)、[线路](src/alicesw/routes.ts)、[动态筛选](src/alicesw/pages/browse.tsx)、[榜单与作者作品](src/alicesw/pages/rankings.tsx)、[评论](src/alicesw/pages/comments.tsx) | [alicesw.json](https://qysg.pages.dev/json/alicesw.json) |
| [要撸小说](https://www.yaoluku.com) | [目录和正文](src/yaoluku/index.ts)、[主站请求和列表](src/yaoluku/books.ts)、[精选、找书和作者作品](src/yaoluku/pages/discover.tsx) | [yaoluku.json](https://qysg.pages.dev/json/yaoluku.json) |
| [PO18文学](https://www.po18dd.com) | [HTML 解析与单页目录](src/po18x/index.ts)、[标准浏览与独立搜索](src/po18x/pages/browse.tsx) | [po18x.json](https://qysg.pages.dev/json/po18x.json) |
| [疯情书库](https://aabook.xyz) | [书源入口](src/fqsk/index.ts)、[线路](src/fqsk/routes.ts)、[找书](src/fqsk/pages/browse.tsx)、[作品榜](src/fqsk/pages/rankings.tsx)、[目录与正文](src/fqsk/reader.ts) | [fqsk.json](https://qysg.pages.dev/json/fqsk.json) |

### 站点回归约定

Pixiv 的三个入口直开对应频道。小说优先展示中文作品，搜索默认合并简繁结果，可按语言和系列、单篇筛选。漫画默认打开日榜，可按页数筛选。插画用方图展示，可选单图或多图。小说和漫画在列表模式下点标签可精确搜索。原生混合搜索覆盖小说和漫画。

在同一发现页搜索后，切换频道可沿用关键词和搜索范围。各频道分别保留浏览和搜索的筛选条件。清空关键词可回到原列表和滚动位置。

点作品卡片或原生简介里的作者名可查看作者作品。页面按作者 ID 查询，优先展示来源频道。只有一种投稿时隐藏频道切换。频道数字取自站点投稿索引，列表合并同系列作品，并略过动图和不可见投稿。合并或过滤后还有下一页时，列表底部显示已检查的投稿数。漫画每批最多补查 3 页系列目录，归属未确认的投稿仍可单独打开。从发现页进入时，点「返回」可恢复原列表和滚动位置。

通过右上角的账号入口登录 Pixiv，返回发现页后检查作品封面。漫画目录按话序排列，超过运行时页数上限时提示所需页数。

单篇小说、漫画和插画的简介可打开[作品评论](src/pixiv/pages/comments.tsx)。小说和漫画也可从章末查看当前投稿的评论。系列按篇或话分开，作者关闭评论时隐藏简介和章末入口。评论支持查看贴图，展开回复时再加载。

从原生简介打开的作者页会占用全屏位置，查看其他作品的评论前需先退出该页。可从发现列表点作者名进入作品列表，再打开作品查看评论。

其余四个书源的找书入口由 App [原生直开](src/shared/discovery.ts)。从找书点进详情，可以打开作者作品等全屏列表。再从这个列表进入另一本书时，如需打开新的全屏列表，请先返回并关闭上一层列表。阅读和半屏评论仍可使用。

- `alicesw` 通过原生 HTTP 请求搜索、详情、目录和正文。首次需要身份或身份失效时，App 在同源首页读取访问令牌，续期由站点处理。登录检查调用当前用户接口，恢复后仍为 401 时返回 `false`。
  - **发现**　[找书、作品榜和作者榜](src/alicesw/pages/discover.tsx)共用发现页。找书支持五种搜索范围、分类、状态、来源、分级、标签多选及排序。六种作品榜可选分类，五种作者榜可进入作者作品，周期随榜单变化。点右侧筛选按钮切换线路或打开「书源设置」。自定义仅接受 HTTPS 根地址，确认保存后可在下拉中复用。地址失效时可点「修复自定义地址」或「恢复默认」。切线后重新打开独立页面，原生书单点右上角刷新。
  - **线路**　按[官方发布页](https://www.alicesw.me/)顺序提供 [01 大陆推荐地址](https://www.alicesw.homes/)（默认）、[02 海外永久地址](https://www.alicesw.com/)、[03 大陆备用地址](https://www.alicesw5.homes/) 和 [04 大陆备用地址](https://www.alicesw8.homes/)。书源设置中可查看所选地址或填写自定义 HTTPS 根地址。书架链接使用官方主站标识，登录会话按实际站点隔离。
  - **正文**　[阅读入口](src/alicesw/reader.ts)在同一实例、同一线路下合并并发取票，复用有效[阅读票据](src/alicesw/ticket.ts)。发起取票的回调超时后，其他等待者可合并补取一次。接口明确要求新票时重取一次，仅在明确返回不可读时提示检查权限。插图按原顺序独立成段。离线用脱敏 HTTP 响应回放，按阅读页独立预期核对。
  - **交互**　简介中的作者、分类和去重标签可点击。简介书评和章末 SVG 章评通过 [HTTP 按需加载评论和回复](src/alicesw/pages/comments.tsx)。缺少评论数时只显示章评入口，屏宽不可用时沿用默认宽度。
  - **缓存**　实例内最多缓存 256 对书号与内部 ID，发现入口在本地生成。缓存未命中时按书号请求，取消、预算和超时继续传播。
- `yaoluku` 使用要撸小说主站 `www.yaoluku.com`。
  - **精选**　首页一次读取大神小说、热门、分类推荐、最近更新和最新上架。点作者进入作品列表，返回时保留原来的栏目。
  - **找书**　支持九个分类和完本筛选，翻页保留完本条件。按书名或作者搜索，站点最多返回 100 条。清除关键词后恢复筛选。详情可打开作者作品和对应分类。
  - **阅读**　完整目录按站点顺序读取，分节标题按位置编号。仅在 403 提示重载当前路径时用原生 CookieJar 重试一次，正文只解码已确认的数据块。
- `fqsk` 的书架和章节统一用 `aabook.xyz` 标识。找书和作品榜由 App [直接打开内嵌页面](src/shared/discovery.ts)，打开时读取当前线路。
  - **线路**　默认 `aabook.xyz`，02 至 05 依次为 `fqbook.cc`、`aabook.net`、`aavbook.cc`、`aabook.cyou`。在发现菜单手动切换，或从书源设置填写自定义 HTTPS 根地址。切换后重新打开独立页面。可从[地址发布页](https://myaavideonet.neocities.org/aabook.html)查看其他入口。
  - **找书**　支持 18 类作品、字数、连载状态、更新时间和五种排序，默认按更新排序。输入书名或作者搜索，保留排序和搜索历史，清空后按当前筛选重新加载。搜索和分类越界回到首页时结束分页。
  - **作品榜**　点击总榜、新书榜和字数榜取站点完整榜单。点击周榜和月榜取榜单总览各自的前十名。
  - **详情**　点击分类进入找书，清除筛选可回到全部作品。作者作品和相关推荐按钮只携带书号，打开或刷新时按当前线路重新读取详情。
  - **阅读**　目录按站点顺序显示字数和更新时间。动态正文的入口、后续请求和 Referer 使用同一线路，清理 `aria-hidden="true"` 子树并检查加载或受限页面，兼容静态正文。
- `po18x` 沿用原书源标识，旧站书籍需重新搜索并换源。[找书](src/po18x/pages/browse.tsx)支持分类、字数和十种排序，书名与作者独立搜索，清空后恢复列表。原生搜索默认按书名搜索，输入 `作者：笔名` 按作者搜索。搜索翻页遇到关键词或页码不符时结束。详情和目录共用 `/info/<id>.html`，仅取「全部章节列表」下的章节。

## 维护示例

单文件书源可直接放在 `src/<id>.ts`。需要多个业务模块时使用 `src/<id>/index.ts`，前台组件放在同级 `pages/`，由入口的 `pages` 声明相对路径。参考 [AliceSW 主源](src/alicesw/index.ts)与[前台页面](src/alicesw/pages/)。

验证发现入口、设置提交、评论与页面切换见 [Playground 指南](../docs/guides/playground.md)。

以下命令均从 **qysg 仓库根目录** 运行。例如，运行 `fqsk` 的回归用例：

```sh
pnpm exec vitest run sources/tests/sources/fqsk.test.ts
```

新增站点时生成 `sources/src/demo.ts`，按实际页面替换骨架中的 `implementation.todo`。可先加 `--preview` 查看生成内容。

```sh
pnpm --silent source new demo --name 示例 --url https://example.invalid --no-find
```

需要补充响应或独立预期时，见[采样指南](../docs/guides/sampling.md)与 [fixture 指南](../docs/guides/fixtures.md)。

## 测试与验证

源测试位于 `sources/tests/sources/<id>.test.ts`。新源和整站改版还需至少一个离线场景，默认读取 `sources/tests/fixtures/<id>/*.scenario.json`。需要诊断具体请求或核对生成后的 App 出口时，例如：

```sh
pnpm --silent source replay sources/tests/fixtures/fqsk/info.scenario.json
pnpm --silent source verify fqsk
```

`replay` 默认输出摘要，可用 `--details` 查看解析结果。失败时从 `diagnostic.code`、`field` 和 `requestId` 找到对应响应。`verify` 汇总类型检查、目标测试、回放和隔离构建后的 App 检查。结果和退出码见[验证契约](../.rsp/specs/tooling.md#验证结果)。各站点的独立断言和采集范围见[正式回归清单](../docs/guides/fixtures.md#正式真实-fixture-与默认回归)。

运行 `pnpm build` 后，可直接打开 `dist/index.html` 预览。示例在 `qysg.pages.dev` 启用 `cleanUrls`，让 App 直接加载 `/html/yaoluku` 等无后缀地址。

本机静态服务器可用 `QYSG_BASE_URL=http://127.0.0.1:8787 pnpm build` 构建，并从该地址提供 `dist/`。指定其他站点时默认使用 `.html` 路径。自行托管时，在[示例项目配置](qysg.config.ts)中按托管服务设置 `baseUrl` 和 `cleanUrls`。
