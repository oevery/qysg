# 内容解析与书籍标识

先选同一本书的搜索结果、详情、目录和正文响应，核对每一步传给下一步的标识。请求参数、登录与编码见 [HTTP 与会话](http.md)。

## 获取和校验响应

- `ctx.fetchPage(url)` 直接返回 DOM。动态正文可先用 `const entry = await ctx.requestPage(url)` 读取 `entry.response.text`。能直接确定动态内容时，按需解析后续片段。需要判断静态正文、检查入口页提示或执行回退时，再访问 `entry.page`。首次读取或解构 `page` 会构建 DOM，重复读取复用同一对象。已有 HTML 用 `ctx.parsePage(html)`。两种页面入口都按实际 DOM 移除脚本和样式，调试数据保留原文。
- `page.find(selector)` 取首个匹配，`findAll` 按文档顺序返回数组。用 `exists()` 判断命中，`matches(selector)` 检查当前节点，`closest(selector)` 从自身向上查找。需要编辑树时先 `clone()` 再操作副本的 `raw`。
- `text()` 去掉首尾空白，`ownText()` 只读直接文本节点。提取简介可用 `text({ exclude: '.tips', layout: 'paragraphs' })`，以 LF 保留换行与段落。`meta('og:title')` 读取首个匹配的 `property` 或 `name` 的 `content`。用 `url(baseUrl)` 补全链接，图片可用 `url(baseUrl, 'data-src', 'src')`。基准地址取实际页面或站点指定的根地址。
- JSON 接口用 `ctx.parseJson(response, 'search.data')`，返回类型是 `unknown`。先校验业务状态和数组结构，再用 `ctx.require` 检查身份字段。只在确认响应代表空结果后返回空列表。

## 搜索与发现列表

混合源可在 `search` 中用 `await ctx.getSearchType()` 选择请求接口。公开类型 `SearchType` 包括 `'all'`（全部）、`'novel'`（小说）、`'audio'`（听书）和 `'comic'`（漫画）。仅 `env === 'searchone'` 且未声明 `getSearchFilter` 时读取 App 分类。其他场景、原生不可用或分类未知时返回 `'all'`。离线测试可用 `runSource(source, 'search', { keyword, page: 1, env: 'searchone' }, { searchType: 'comic' })` 模拟选择。

下面的例子假设搜索页用 `#results` 包含作品条目，`.title` 是详情链接。把选择器和参数改成已观察到的站点规则。

```ts
import { bookList, defineSource } from '@oevery/qysg-source-kit'

export default defineSource({
  id: 'demo',
  name: '示例',
  url: 'https://example.invalid',
  operations: {
    async search(ctx, { keyword, page }) {
      const document = await ctx.fetchPage('https://example.invalid/search', {
        query: { q: keyword, page },
        debugType: 'list',
      })
      return bookList(ctx, document, (row) => {
        const link = row.find('a.title')
        return {
          name: link.text(),
          bookUrl: link.url('https://example.invalid')
        }
      }, {
        within: '#results',
        items: 'article',
        containerField: 'search.list',
        invalid: 'error',
        itemField: 'search.book',
      })
    },
  },
})
```

`within` 限定查找范围，`container` 可额外检查页面标记。容器缺失会报告 `containerField`，有效容器内没有条目时返回 `[]`。页面混有缺名或缺地址的占位条目时可用 `invalid: 'skip'`。JSON 结果在校验后用 `createBook({ name, bookUrl })` 补齐展示字段。

原生 `search` 和 `browse` 返回书籍数组。[浏览页加载器](browse.md#查询与分页)还需要 `hasMore`。用实际页码、总页数或下一页链接判断结束。站点可能重复首页或返回其他关键词的缓存页，先核对响应再追加。

## 详情与目录

1. `getBook` 接收列表的 `bookUrl`。`createBookDetail(ctx, fields)` 检查书名、书籍地址和目录地址。仅当详情页确实包含完整目录时才用 `bookUrl` 作为 `tocUrl`。接口内部 ID 和公开书号可能不同。
2. 单页目录用 `extractChapters(ctx, document, { baseUrl, within: '#all', items: 'dd a', validation: 'links' })`。与书单相同，`within` 限定在首个匹配容器。要覆盖多组列表时，可用 `container` 检查页面标记，并在 `items` 中写完整选择器。
3. 默认从条目读取文本和链接。自定义 `map(item, baseUrl, index)` 接收当页原始行号，返回包含 `name`、`chapterId` 的对象，可带 `isVip`、`isPay`、`isVolume` 或 `tag`。返回 `null` 跳过占位行。`'named-items'` 要求保留的条目有名称且有效结果非空。`'links'` 要求有原始匹配，跳过缺名或缺地址的条目。`'container'` 允许空中间页。JSON 目录用 `createChapter(fields, index)`，按阅读顺序从 0 编号。
4. 分页目录使用 `chapterPages(ctx, tocUrl, { within, items, next })`。`next(document)` 返回相对当前页的下一页地址，末页返回空串。首页已给出全部后续页时，用 `pages` 代替 `next`。两种模式都检查循环和页数预算，按页序保留每个 `chapterId` 的第一条，重新连续编号，最终为空时报错。

以下片段假设首页的 `.more a` 按阅读顺序给出其余分页，且每页目录中的相对章节地址以该页为基准。

```ts
return chapterPages(ctx, tocUrl, {
  within: '#chapters',
  items: 'li',
  pages: first => first.findAll('.more a').map(link => link.attr('href')),
  concurrency: 3,
  map: (row, base) => ({
    name: row.text({ exclude: '.badge' }),
    chapterId: row.find('a').url(base),
    isVip: row.matches('.vip'),
  }),
})
```

## 正文与图片

`getContent` 使用目录项的 `chapterId`。参照[离线正文示例](../examples/offline/src/demo.ts)，用 `readContent(ctx, page, 'article', { baseUrl: chapterId })` 提取并检查正文。站点需要先去掉特有前缀或判断回退时，用 `extractContent(container, options)` 得到字符串，处理后调用 `requireContent(ctx, page, text)`。纯文字接口用 `readTextContent(ctx, text)` 统一为 CRLF，`{ lineBreaks: 'paragraph' }` 将连续换行归为段落。

- `exclude` 在独立的正文容器内匹配后代，原页可继续查询。与 `image.resolve` 合用时回调看到已移除匹配项的副本。`readContent` 用相同规则检查容器内的标题，页面其他位置的提示仍然生效。正文单独解码时，用 `readContent(ctx, page, ctx.parsePage(decoded))` 同时检查入口页和解码片段。
- 分两步提取和校验时，`requireContent` 会检查传给它的页面。若隐藏内容也会影响标题判断，先在独立片段或 `clone()` 的副本中移除干扰节点，再把同一份内容用于两步。
- `filter.classes` 默认过滤常见广告和导航类名，误伤正文时设为 `false`。`filter.adText` 启用短广告文本过滤，默认沿用 `sanitize` 的值。优先用已确认的选择器，核对自然语言中的网址是否完整。
- `indent: 'preserve'` 保留段首全角缩进。正文为空、缺少容器或遇到提示页时查看 `content.text` 的 `reason`，用[离线诊断](offline-verification.md#查询页面与解释正文)复查样本。

插图用 `imageLayout: 'block'` 独立成段。默认按 `src`、`data-src` 取值。遇到占位图可传 `image: { attributes: ['data-original', 'src'] }`。需要筛图或附加请求头时，`image.resolve(element, src)` 接收补全后的地址，返回地址、`ImageReference` 或 `null`。仅取文字用 `image: false`。

封面和 `contentImage()` 共用 `{ url, headers?, js?, imageDecode? }`，正文的换行由源决定。图片附加选项由库序列化为标准 JSON，可与 Base64 图片共用。普通 URL 携带选项时将逗号编码为 `%2C`。启用 `imageDecode` 需实现 `decryptImage(ctx, { url, imageBase64 })` 并返回 `Uint8Array`。

用[离线回放](offline-verification.md)固定请求、响应和独立预期。若页面依赖渲染，记录实际 DOM 的来源，单独说明 App 中的图片布局与点击验收结果。
