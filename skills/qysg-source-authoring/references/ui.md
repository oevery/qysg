# 展示与交互

简介和目录由 App 排版。正文中的气泡和章末按钮通过命名动作打开半屏，半屏可以显示评论或自定义页面。以下示例从 `@oevery/qysg-source-kit/ui` 按需导入组件。

## 简介与目录

将 `bookIntro` 的返回值传给详情的 `intro`，将 `chapterTag` 的返回值传给章节的 `tag`。缺失的字段可以省略。

```ts
import { bookIntro, chapterTag } from '@oevery/qysg-source-kit/ui'

const intro = bookIntro({
  summary: '一封寄往春天的信。',
  updatedAt: '2026-12-08T15:21:32+08:00',
  chapterCount: 14,
  meta: ['评分 9.6', '3.2 万收藏'],
  fields: [
    { label: '作者', value: '青山', url: 'https://example.org/authors/7' },
    { label: '分类', value: '都市' },
  ],
  tags: [
    { label: '成长', url: 'https://example.org/tags/1' }
  ],
})

const tag = chapterTag({ wordCount: 4546, publishedAt: '2026-12-08 15:21' })
```

字段和标签提供 HTTP(S) 地址后可点击。自定义副标题可用 `formatMeta` 组合 `formatWordCount` 和 `formatDateTime` 的结果。时间保留站点时刻，默认精确到分钟。

`bookIntro` 自动清理纯文本简介。自行提取的正文可调用包根入口的 `cleanText`，统一换行，移除空行、行首尾空白、零宽空格和 BOM，保留组合表情。站点特有的广告和隐藏节点应在提取时处理。

## 章末按钮与缓存点击

这个最小书源只实现正文操作，用固定数据演示章末点击。接入站点时替换章节标识、正文和评论数据。

```ts
import { defineSource } from '@oevery/qysg-source-kit'
import { action, chapterComments, communityPage } from '@oevery/qysg-source-kit/ui'

const url = 'https://example.org'

export default defineSource({
  id: 'demo',
  name: '章评示例',
  url,
  actions: {
    async comments(ctx, chapterId) {
      if (chapterId !== '42')
        throw new Error('无效章节')
      const comments = [
        { id: '1', author: '读者', content: '期待下一章' }
      ]
      const html = communityPage({
        title: '章评',
        tabs: [
          { id: 'chapter', comments }
        ]
      })
      await ctx.browser.sheet({ url, title: '章评', html })
    },
  },
  operations: {
    async getContent(ctx) {
      const button = chapterComments({
        count: 1,
        action: action('comments', '42'),
        width: await ctx.screenWidth(),
      })
      return ['第一章的正文。', button].filter(Boolean).join('\n')
    },
  },
})
```

App 可能直接显示缓存正文。将处理器注册在 `defineSource.actions`，通过 `action(名称, 字符串参数)` 传入公开标识，点击时校验参数。避免依赖上次 `getContent` 的局部状态，也不要把凭据写入缓存。

- **段评**　用 `commentBubble({ count, action })` 紧跟对应段落。章末按钮单独占一行。两者在数量未知时都返回空串。
- **书评**　在 `bookIntro` 的 `actions` 数组中传入 `{ label: '书评', count, action: action('book', bookId) }`，并在书源中注册 `book` 处理器。

## 按需加载评论

每个入口只传需要的 Tab。`book`、`chapter`、`paragraph` 自带中文名称，只有一个 Tab 时隐藏导航。静态列表传 `comments`，展开回复只显示已有的 `replies`。

动态列表省略 `comments`，在页面的 `script` 中定义 `window.loadComments`。以下示例假设同源接口直接返回 `{ items: CommentItem[], total?: number, more?: boolean }`，实际接入时按站点响应映射字段。

```ts
import { card, communityPage, text } from '@oevery/qysg-source-kit/ui'

const html = communityPage({
  title: '书评',
  tabs: [
    {
      id: 'book',
      sorts: { latest: '最新', hot: '最热' }
    },
    {
      id: 'about',
      label: '说明',
      content: card(text('仅展示公开书评。'))
    },
  ],
  script: `
    window.loadComments = async ({ id, sort, page, parent }) => {
      const url = new URL('/api/books/7/comments', location.origin)
      url.searchParams.set('type', id)
      url.searchParams.set('page', String(page))
      if (parent) url.searchParams.set('parent', parent)
      if (sort) url.searchParams.set('sort', sort)
      const response = await fetch(url)
      if (!response.ok) throw new Error('加载失败')
      return response.json()
    }
  `,
})
```

将 `html` 传给 `ctx.browser.sheet`，`url` 使用站点地址。半屏脚本在独立 WebView 中执行，无法访问书源闭包或 `ctx`。

- `sorts` 的键传给加载器，首项为默认值。`select` 隐藏单个选项，两三项用分段按钮，更多选项用下拉框。
- `page` 从 1 开始。有下一页时返回 `more: true`。加载失败可重试。
- `replyCount` 大于已有回复数时，展开会从第一页请求完整回复列表。`parent` 为评论 ID，此时 `sort` 为 `undefined`。

## 自定义半屏

在页面或 Tab 的 `header`、`footer` 中插入组件。自定义 Tab 用 `label` 指定名称，`content` 提供内容。独立页面用 `page({ title, body })`，插槽接受单个组件或组件数组。站点文本用 `text` 转义，`html()`、`styles` 和 `script` 仅传入作者可信内容。

实机验证时，分别从新加载和缓存的正文点击按钮，核对打开的章节，再检查排序、翻页和展开回复。

## 发现设置页

原生下拉和网页复用同一组字段。下例只在发现页露出线路，完整地址保留在网页输入框中。将两个函数分别放入 `operations.getDiscoveryEntries` 和 `actions.edit`。

```ts
import type { SourceContext } from '@oevery/qysg-source-kit'
import { find } from '@oevery/qysg-source-kit'
import { action, settingsPage } from '@oevery/qysg-source-kit/ui'

const preferences = find.settings({
  route: find.select({
    title: '线路',
    options: ['推荐', '自定义'],
    default: '推荐'
  }),
  address: find.input({ title: '访问地址' }),
  tips: find.select({
    title: '显示更新提示',
    options: ['关', '开'],
    default: '开'
  }),
})

async function getDiscoveryEntries(ctx: SourceContext) {
  const [route] = await preferences.entries(ctx)
  return find.group('发现', [
    route,
    find.button('书源设置', action('edit')),
    find.list('全部', '/all?page={{page}}')
  ])
}

async function edit(ctx: SourceContext) {
  await settingsPage(ctx, preferences, {
    title: '书源设置',
    controls: {
      address: {
        type: 'url',
        format: 'https-origin',
        required: true,
        when: { key: 'route', value: '自定义' },
        placeholder: 'https://example.org',
      },
      tips: { type: 'switch' },
    },
  })
}
```

- 开关按选项顺序对应关、开。文本、网址和数字都按字符串保存，数字支持小数。网址默认允许 HTTP 和 HTTPS，`format: 'https-origin'` 限定 HTTPS 根地址，允许末尾斜杠。
- `when` 依据当前草稿判断。普通保存时隐藏字段保留打开时的值。恢复后继续编辑则使用默认值作为隐藏字段的基准。字段标题是缓存键，修改标题会切换到新键。
- 网页就地提示格式错误。右上角 ✓ 确认当前草稿，恢复默认也要确认。源端 `validate` 返回可公开显示的提示。保存、恢复、取消、无效结果和编辑冲突分别返回 `saved`、`reset`、`cancelled`、`invalid` 和 `conflict`。缓存或网页桥接失败会抛出错误，由 App 动作统一提示。保存结果未确认时请重新打开核对，避免自动重试写入。已保存后刷新超时会提示手动刷新。
- 在书源模块中创建并复用同一个设置组。字段和选项在建组时固定，动态菜单可复制字段后调整展示。原生恢复可用 `const values = await preferences.reset(ctx)` 取得已验证的设置值。
- 在每次业务请求前调用 `await preferences.read(ctx)`。原生可直接选择自定义，站点仍需处理地址缺失和业务校验。保存会请求刷新菜单。当前列表可能仍显示缓存数据，实机验收用独立列表地址和实际请求记录核对。
- `layout` 接收以字段名索引的组件，每个字段放置一次。可传 `header`、`footer`、`styles` 和 `script`。作者脚本修改控件后触发冒泡的 `input` 或 `change` 事件，让草稿同步更新。

## 单独组合表单

```ts
import { button, divider, field, form, formStyles, input, notice, page, toggle } from '@oevery/qysg-source-kit/ui'

const html = page({
  title: '显示选项',
  styles: formStyles,
  body: form([
    field('每页数量', input({ name: 'count', type: 'number', value: '20' }), '建议 10 到 50'),
    toggle('tips', '显示更新提示', true),
    divider(),
    button('预览', 'preview'),
    notice(''),
  ]),
  script: `
    const form = document.querySelector('form')
    form.querySelector('button').onclick = () => {
      const count = form.elements.namedItem('count').value
      const tips = form.elements.namedItem('tips').checked
      form.querySelector('[role=status]').textContent = '每页 ' + count + ' 条，提示' + (tips ? '开启' : '关闭')
    }
  `,
})
```

`field` 的第四个参数可显示字段错误，`button` 的第三个参数控制初始禁用状态。独立页面自行处理提交和持久化。
