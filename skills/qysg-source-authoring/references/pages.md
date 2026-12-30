# 独立页面

主源负责向 App 注册操作和命名动作。发现菜单直开用 `ctx.page.url`，需要等待全屏页面返回时用 `ctx.page.open`，阅读时打开评论用 `ctx.page.sheet`。三者都按页面名加载独立的 Preact 组件。原生菜单的构造见[原生展示](presentation.md)。

## 选择打开路径

- 找书、榜单等列表用 `find.webview` 配合 `ctx.page.url` 直开。用户从列表点书进入原生详情后，简介按钮仍可通过 `ctx.page.open` 打开作者作品或相关推荐。
- 设置等需要回传的页面用 `await ctx.page.open(...)`。同一 App 主源实例的 `ctx.page.open`、`ctx.browser.startHtml` 和 `ctx.browser.start` 共用一个全屏位置。占用时再次打开全屏或半屏会按动作反馈规则提示（`operation / browser.busy`）。等用户返回后再点击，避免自动重试。省略 `await` 仍会占用该位置。
- Mac 和 Android 的原生全屏调用可能在约 60 秒后超时。页面仍可浏览时，`ctx.page.open` 会以 `timeout / browser.startHtml.detached` 结束。关闭后约 3 秒内再开页可能提示占用，稍后重新点击即可。设置使用 `openSettings` 和 `SettingsPage`，通过原生 ✓ 提交。超时后按提示关闭页面，重新打开并编辑。
- 全屏列表内可继续打开原生书籍详情。需要连续浏览多层列表时，用 [Drilldown](browse.md#通用列表与单层详情) 在当前页面切换。需要在详情点击书评时，让 App 直开发现列表。
- 实机验收时从发现直开列表，点书进入详情，再打开关联列表。进入第二本书后尝试再次打开全屏，检查提示是否即时、返回时是否有积压弹窗、关闭列表后能否重新打开。跨实例或原生延迟派发的点击需要实机确认。

## 注册页面

普通源只需要 SDK 根入口。开发页面时安装 `preact@10`，在 TypeScript 配置里使用 `jsx: "react-jsx"`、`jsxImportSource: "preact"`，包含 `src/**/*.tsx`。主源只登记相对路径，避免 Node 导入书源时加载样式和页面。

在 `src/demo.ts` 注册以下两个页面，并分别创建 [browse.tsx](browse.md#带筛选的浏览页) 和 [comments.tsx](ui.md#按需加载评论)。只使用浏览页时，删除 `comments` 路径和同名动作。

```ts
import { defineSource, find } from '@oevery/qysg-source-kit'

export default defineSource({
  id: 'demo',
  name: '示例',
  url: 'https://example.org',
  enabledFind: true,
  pages: { browse: './browse.tsx', comments: './comments.tsx' },
  operations: {
    async getDiscoveryEntries(ctx) {
      return [
        find.webview('浏览', ctx.page.url('browse', { title: '浏览' }))
      ]
    },
  },
  actions: {
    async comments(ctx, id) {
      if (/^\d+$/.test(id)) {
        await ctx.page.sheet('comments', {
          url: 'https://example.org',
          title: '章评',
          input: { id }
        })
      }
    },
  },
})
```

多文件源使用 `src/<id>/index.ts`，前台模块放入同级 `pages/`。在主源定义 `const pages = { comments: './pages/comments.tsx' } as const` 并传给 `defineSource`。提取动作时使用 `SourceContext<keyof typeof pages>`，让跨文件调用也能检查名称。

## 传入数据与共享请求

`ctx.page.url` 同步返回完整的 Base64 HTML 地址。每个入口都会携带一份页面，适合传入初始标签等公开数据。App 可能复用旧菜单，线路等可变设置可在页面打开后通过源内缓存读取。CLI 的发现操作和验证会编译页面。Node 测试可向 `createRuntime`、`runSource` 或 `replaySource` 注入 `renderPage`。

`qysg build` 在内存中编译页面和主源。两端可导入同一份查询函数，主源与全屏页面可通过源内缓存共享持久化数据。页面通过 `useSource().input` 取得可序列化输入，使用前按实际结构校验。半屏用 `ctx.page.sheet(name, { url, title, input })` 指定原点。

HTML 半屏沿用 `ctx.http`，普通请求自动使用同源 fetch。将 `url` 设为接口所在站点，在页面用 `new URL('/api/', document.baseURI).href` 建立客户端。请求携带同源 Cookie，遵循浏览器的请求头和跳转限制。Mac 和 Android 的半屏原生缓存和二次开页能力受限，所需设置在主源读取后通过 `input` 传入，排序与回复在页内处理。

页面使用 `useSource()` 获取 `http`、`cache`、`parallel`、`fetchPage`、`requestPage`、`parsePage`、`parseJson`、`require` 和 `app`。前台页面和主源的内存独立，跨页面恢复见[状态与并发](state.md)。在发现直开或全屏页面，通过 `app.openBook(bookUrl)` 请求原生详情，`app.searchBooks(keyword)` 打开原生搜索。处理调用失败，入架状态以 App 为准。站点文本用 JSX 文本节点，避免注入可执行脚本。

页面模块默认导出函数组件。共用请求函数可以只接收所需的上下文字段，例如 `Pick<SourceContext, 'http' | 'parseJson' | 'require'>`。主源和页面各有自己的 DOM 与内存实例，依赖站点线路的页面可由主源通过 `input` 显式传入已选原点。设置保存交给[主源提交](ui.md#发现设置页)。

## 验证

在项目根目录运行 `pnpm exec qysg source inspect demo --json`，确认页面路径和动作。执行 `pnpm exec qysg build` 检查脚本与样式能否内联。具备测试和场景后，按[离线验证](offline-verification.md)检查生成的 HTML。用目标 App 验收原生回传、键盘、详情打开和返回。
