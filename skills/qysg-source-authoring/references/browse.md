# 浏览与列表

先按[独立页面](pages.md)注册页面。所有组件和 Hook 从 `@oevery/qysg-source-kit/ui` 导入。

| 任务 | 入口 |
| --- | --- |
| 书籍浏览、搜索、筛选 | `BrowsePage` |
| 自行排列搜索栏、筛选和书籍列表 | `useBrowse`、`SearchBar`、`FilterSheet`、`BookList` |
| 切换频道、榜单和周期 | `Tabs`、`Segmented`、`useSelection` |
| 扩展书籍信息、展示排名 | `BookCard` |
| 作者、专题、书单等非书籍数据 | `PagedList`、`ListItem` |
| 进入作者作品或分类详情后返回 | `Drilldown` |
| 自行管理分页布局 | `createPager`、`usePager`、`ListStatus` |

## 带筛选的浏览页

将下面的本地示例保存为 `src/browse.tsx`。示例用书名或作者过滤已有数据。接入真实站点时把 `load` 替换成分页请求。

```tsx
import type { BrowseOptions } from '@oevery/qysg-source-kit/ui'
import { createBook } from '@oevery/qysg-source-kit'
import { BrowsePage } from '@oevery/qysg-source-kit/ui'

const books = [
  createBook({
    name: '云海来信',
    author: '江远',
    kind: '幻想',
    bookUrl: 'https://example.invalid/1'
  }),
  createBook({
    name: '第三座岛',
    author: '迟雨',
    kind: '科幻',
    bookUrl: 'https://example.invalid/2'
  }),
]

const options: BrowseOptions = {
  search: {
    scopes: { title: '书名', author: '作者' },
    authorScope: 'author',
    mode: 'combined',
    history: true,
  },
  filters: [
    {
      key: 'kind',
      label: '分类',
      options: { all: '全部', 幻想: '幻想', 科幻: '科幻' }
    },
  ],
  async load(ctx, { keyword, scope, filters }) {
    const items = books.filter(book =>
      (scope === 'author'
        ? book.author
        : book.name).includes(keyword)
      && (filters.kind === 'all' || filters.kind === book.kind))
    return { items, hasMore: false }
  },
}

export default function Browse() {
  return <BrowsePage {...options} />
}
```

## 查询与分页

`load(ctx, query)` 接收 `keyword`、`scope`、`filters`、`selections`、`sort` 和从 1 开始的 `page`。返回 `{ items, hasMore, total?, maxPages?, skippedKeys? }`，真实空结果返回 `{ items: [], hasMore: false }`。失败时抛错，组件保留当前结果并提供重试。书籍按 `bookUrl` 去重。`total` 使用站点总数。

如果站点返回了投稿，但需要在本地过滤部分内容，可把被过滤的标识放进 `skippedKeys`，与列表去重键使用同一种标识。整页被过滤时仍按站点的 `hasMore` 翻页。之后同一条目可见时仍会展示。

允许单页重叠。连续两页追加都没有新条目且站点仍返回 `hasMore: true` 时，分页器停止追加并提示原因。可在第一页设置正安全整数 `maxPages` 限制页数，后续返回新值可更新上限。刷新成功后按新首页重新计算。自绘列表可读取 `pager.diagnostic` 的 `page`、`code` 和 `message`。当 `pager.failed` 为真，调用 `pager.next()` 重试失败页。重复和页数限制使用 `pagination` 和 `budget`，可调用 `pager.refresh()` 重新加载。

| 使用场景 | 配置 |
|---|---|
| 搜索与筛选同时生效 | `search.mode: 'combined'`，默认值 |
| 关键词搜索走独立接口 | `search.mode: 'independent'`，清空后恢复浏览与滚动位置 |
| 搜索只允许部分条件 | `search.mode: ['kind', 'sort']`，仅将这些条件传给加载函数 |
| 纯分类或纯搜索 | 省略 `search` 或设置 `search.only: true` |
| 历史记录 | `search.history: true` 保存最近十组关键词和范围，也可传入源内缓存键 |
| 默认排序 | `sort: { label: '排序', options: { new: '最新', hot: '热门' }, default: 'new' }` |
| 从详情进入分类 | `initialValues={{ catId: 'xianxia' }}` 首次选中分类，清除时回到 `catId` 组的默认值 |

## 动态筛选

`filters` 中每组的 `key` 必须唯一，`sort` 留给排序。单选默认取首项，也可用 `default` 指定选项键。

多选组声明 `{ key: 'tags', label: '标签', multiple: true, options: tags }`，可用 `max` 限制数量。加载器从 `selections.tags` 读取数组，从 `filters.kind` 读取单选值。只发送当前搜索模式允许的条件。需要延迟加载标签时，在 `onFilterOpen` 中请求并更新组件状态，将 `options`、`loading` 和失败时的 `retry` 传给多选组。

## 榜单与周期

外部条件用 `queryKey` 表达，值变化后从第一页重载并保留仍有效的筛选。下面的控件随父组件传入的选项变化。切换时保留有效值，失效时回到默认项或首项。空组的 `value` 和 `control` 均为 `undefined`。

```tsx
import type { BrowseOptions } from '@oevery/qysg-source-kit/ui'
import { BrowsePage, Segmented, useSelection } from '@oevery/qysg-source-kit/ui'

export function Board({ board, periods, request }: {
  board: string
  periods: Record<string, string>
  request: (board: string, period?: string) => BrowseOptions['load']
}) {
  const period = useSelection(periods, 'week')
  return (
    <>
      {period.control && <Segmented label="周期" {...period.control} />}
      <BrowsePage
        queryKey={[board, period.value ?? null]}
        load={request(board, period.value)}
      />
    </>
  )
}
```

`request` 根据榜单和周期返回加载函数。由书源决定空组时省略参数还是使用固定周期。

## 书籍卡片与网格

`title`、`subtitle` 和 `actions` 控制标题栏。传入 `header` 会接管整个标题栏。`layout="grid"` 默认显示网格，`fixedLayout` 固定布局，`hideRefresh` 隐藏刷新。默认卡片显示纯文本简介和 HTTP(S) 封面。点击调用 `ctx.app.openBook(bookUrl)`，实际阅读需要主源实现详情、目录和正文。可用 `open` 定制打开动作。

书籍扩展字段可通过 `BrowsePage<T>` 传到 `card(book, actions, index)`。卡片支持 `leading`、`badge`、`trailing`、`subtitle`、`meta` 和底部子元素。

在 `BrowsePage` 上使用 `card={(book, actions) => <BookCard book={book} {...actions}><small>已收藏</small></BookCard>}` 添加进度或标签。`BookCard` 从 `@oevery/qysg-source-kit/ui` 导入。自绘卡片可直接调用 `actions.onOpen(book.bookUrl)`，配置了 `search.authorScope` 时可调用 `actions.onAuthor?.(book.author)`。列表动作和独立卡片的默认动作每页同时只打开一本书，调用较慢时显示提示，失败后允许重试。独立使用 `BookCard` 并传入自定义 `onOpen` 时，由回调负责互斥和失败反馈。

## 通用列表与单层详情

`PagedList` 的 `load(page)` 沿用[查询与分页](#查询与分页)的返回结构，`itemKey` 指定去重键，`renderItem(item, index)` 渲染每一项。`renderHeader` 可读取已加载数量 `count`、站点总数 `total`、`loading` 和 `refresh`。`ListItem` 支持 `leading`、`title`、`subtitle`、`trailing` 和子内容。传入 `onClick` 后整行成为按钮。

沿用[榜单与周期](#榜单与周期)示例时，给 `PagedList` 传入 `queryKey={[board, period.value ?? null]}`。键变化后从第一页重新加载。仅替换 `load` 函数会保留已有条目和页码。

下面用本地数据演示两层内容。`Drilldown` 进入详情时滚到顶部，返回时恢复原列表的分页和窗口位置。将 `detail` 的内容替换为按作者 ID 请求作品的 `BrowsePage`，即可接入作者榜。

```tsx
import { Drilldown, ListItem, PagedList, PageHeader } from '@oevery/qysg-source-kit/ui'

interface Author { id: string, name: string }

export default function Authors() {
  return (
    <Drilldown<Author> backLabel="返回作者榜" detail={author => <PageHeader title={author.name} />}>
      {open => (
        <PagedList<Author>
          load={async () => ({
            items: [
              { id: '42', name: '青山' }
            ],
            hasMore: false
          })}
          itemKey={author => author.id}
          renderHeader={({ refresh, loading }) => (
            <PageHeader title="作者榜" onRefresh={refresh} loading={loading} />
          )}
          renderItem={(author, index) => (
            <ListItem leading={index + 1} title={author.name} onClick={() => open(author)} />
          )}
        />
      )}
    </Drilldown>
  )
}
```

自绘分页时，每个查询只创建一个 `createPager(loadPage, itemKey)` 实例，使用 `usePager(() => pager)` 取得加载函数。首次挂载或查询变化时调用加载函数，把 `pager`、`load` 和 `empty` 传给 `ListStatus` 显示加载、空结果和重试。

仓内可对照 `sources/src/po18x/pages/browse.tsx` 的独立搜索，以及 `sources/src/alicesw/pages/` 下 `browse.tsx` 的动态标签和 `rankings.tsx` 的两类榜单。
