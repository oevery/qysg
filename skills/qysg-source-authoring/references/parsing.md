# 内容解析与书籍标识

先选同一本书的搜索结果、详情、目录和正文响应，核对每一步传给下一步的标识。请求参数、登录与编码见 [HTTP 与会话](http.md)。

## 获取和校验响应

- `ctx.fetchPage(url)` 返回可查询的 DOM。需要同时读取状态和原文时，使用 `const { response, page } = await ctx.requestPage(url)`。已有 HTML 用 `ctx.parsePage(html)`。
- `page.find(selector)` 取首个匹配，`findAll` 遍历结果。`text()` 去掉首尾空白，`url(baseUrl)` 补全链接，图片可用 `url(baseUrl, 'src')`。基准地址取实际页面或站点指定的根地址。
- JSON 接口用 `ctx.parseJson(response, 'search.data')`，返回类型是 `unknown`。先校验业务状态和数组结构，再用 `ctx.require` 检查身份字段。只在确认响应代表空结果后返回空列表。

## 搜索与发现列表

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
2. `getChapters` 读取 `tocUrl`。单页目录用 `extractChapters(ctx, document, { baseUrl, container, items, validation })`。`container` 只检查页面标记，`items` 从文档查找，选择器应限定到完整目录，避开最近更新等重复区域。
3. `validation: 'named-items'` 要求原始链接有名称且有效结果非空。`'links'` 要求有原始链接，跳过缺名或缺地址的条目。`'container'` 允许空中间页。JSON 目录用 `createChapter(fields, index)`，按阅读顺序从 0 编号。
4. 分页目录使用 `chapterPages(ctx, tocUrl, { container, items, next })`。`next(document)` 返回下一页地址，末页返回空串。相对下一页按当前页解析。遍历器检查循环和页数预算，按 `chapterId` 去重并重新编号，最终目录为空时报错。

## 正文与图片

`getContent` 使用目录项的 `chapterId`。参照[离线正文示例](../examples/offline/src/demo.ts)，用 `readContent(ctx, page, 'article', { baseUrl: chapterId })` 提取正文。`exclude` 选择器只从副本移除匹配节点。用已知的段落和章节边界核对结果，特别留意广告、隐藏内容和动态加载页。

插图用 `imageLayout: 'block'` 独立成段。默认按 `src`、`data-src` 取值。遇到占位图可传 `image: { attributes: ['data-original', 'src'] }`。需要筛图或附加请求头时，`image.resolve(element, src)` 接收补全后的地址，返回地址、`ImageReference` 或 `null`。仅取文字用 `image: false`。

封面和 `contentImage()` 共用 `{ url, headers?, js?, imageDecode? }`，正文的换行由源决定。图片附加选项由库序列化为标准 JSON，可与 Base64 图片共用。普通 URL 携带选项时将逗号编码为 `%2C`。启用 `imageDecode` 需实现 `decryptImage(ctx, { url, imageBase64 })` 并返回 `Uint8Array`。

用[离线回放](offline-verification.md)固定请求、响应和独立预期。若页面依赖渲染，记录实际 DOM 的来源，单独说明 App 中的图片布局与点击验收结果。
