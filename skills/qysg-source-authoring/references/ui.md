# 通用组件、评论与设置

[注册页面](pages.md)后，从 `@oevery/qysg-source-kit/ui` 导入组件。搜索筛选、书籍卡片和作者列表见[浏览与列表](browse.md)。

## 布局与选择

`Page` 包裹页面内容。`PageHeader` 用 `leading`、`title`、`subtitle` 和 `actions` 排列标题栏，传入 `onRefresh` 显示刷新按钮，`loading` 为真时禁用刷新。标题栏下方的内容放在子元素中。

多个面板用 `Tabs`，开启 `restoreScroll` 后切回时恢复滚动位置。用 `Segmented` 展示少量互斥选项，连续控件的间距由父容器的 `gap` 控制。

页面单选从 `/ui` 导入 `Select`，例如 `<Select label="排序" options={orders} value={order} onChange={setOrder} />`。选项可传键名到显示文本的映射或唯一字符串数组。组件使用受控值，选中后立即回调，取消保留原值。弹层支持方向键、Home、End、Enter 和 Esc。

自定义表单使用 `qysg-input`、`qysg-button`、`qysg-link` 和 `qysg-switch`。单选和复选将原生输入与文字放进 `<label class="qysg-choice">`。滑块、进度和折叠说明分别给原生元素加 `qysg-range`、`qysg-progress`、`qysg-details`。主操作使用表单的提交按钮。

## 页面样式

打开页面时用 `theme.mode` 指定 `auto`、`light` 或 `dark`。在页面中 `import './theme.css'`，按需覆盖下表中的变量。多个页面合并编译，局部样式用容器选择器限定。调整强调色时同时检查 `--qysg-accent`、`--qysg-on-accent` 和 `--qysg-accent-soft` 在明暗背景上的可读性。

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `--qysg-page-padding` | 12px | 页面左右留白 |
| `--qysg-section-gap` | 10px | 区块间距 |
| `--qysg-item-gap` | 6px | 组件间距 |
| `--qysg-inline-gap` | 4px | 行内关联项 |
| `--qysg-control-height` | 36px | 搜索、表单和主操作 |
| `--qysg-control-height-sm` | 32px | 工具栏与紧凑按钮 |
| `--qysg-book-padding` | 8px | 书籍和列表行上下内边距 |
| `--qysg-cover-width` | 64px | 列表封面宽度 |

```css
/* theme.css */
:root {
  --qysg-page-padding: 16px;
  --qysg-control-height: 40px;
  --qysg-cover-width: 72px;
}
```

## 按需加载评论

动态评论有准确回复数时传 `replyCount`。像 Pixiv 这样只返回是否有回复的站点可以传 `hasReplies: true`，组件显示「展开回复」，点击后按父评论加载。评论图片全部加载失败时可点击重试。

`comments.tsx` 默认导出 Preact 组件。通过 `useSource().input` 读取入口传来的 JSON，并校验结构。动态 `CommunityPage` 的 `load({ page, sort, parent })` 返回 `{ items, more, total?, maxPages? }`，提供 `total` 时显示评论总数。主评和回复各自遵循[分页限制与重试](browse.md#查询与分页)。回复加载使用 `parent`。静态评论直接传入 `comments`，回复数取自内嵌的 `replies`。评论图片支持点击查看大图，头像缺失或加载失败时显示昵称首字。主评超过四行、回复超过三行可展开，分页回复在左侧继续加载，右侧收起后保留已读回复。

有真实评分时，给 `CommentItem` 传 `rating: { value: 4.5 }` 或 `rating: { value: 8.6, max: 10 }`。默认满分 5，组件按比例填充五颗星。真实零分显示空星，缺失评分应省略字段。非有限数、非正满分和越界评分会隐藏。自定义页面从 `/ui` 导入 `Rating`，使用 `<Rating value={8.6} max={10} compact />` 展示原始分数，颜色可覆盖 `--qysg-rating`。

```tsx
import { CommunityPage, useSource } from '@oevery/qysg-source-kit/ui'

export default function Comments() {
  const { input } = useSource()
  if (!input || typeof input !== 'object' || !('id' in input) || typeof input.id !== 'string')
    return <p>缺少章节标识</p>
  return <CommunityPage title={`章节 ${input.id}`} comments={[]} />
}
```

## 发现设置页

从根入口导入 `find` 和 `openSettings`。用 `find.settings` 定义字段，注册 `pages: { settings: './settings.tsx' }`。页面模块写 `export { SettingsPage as default } from '@oevery/qysg-source-kit/ui'`。动作中调用 `await openSettings(ctx, group, { title: '设置', page: 'settings' })`。使用 `controls` 声明字段类型、格式及条件，开关对应两个选项。使用 `panels` 时面板 ID 唯一，每个字段恰好归属一个面板，`descriptions` 提供选项说明。保存时主源再次校验并提交，关闭即取消。

字段定义与原生缓存键见[原生展示](presentation.md#发现菜单与设置)。

## 页面操作与反馈

底部菜单用 `Sheet`，长内容在标题和 `footer` 之间滚动。用 `notify` 给出当前页提示，需要提前结束时调用它返回的函数。

```tsx
import { Sheet, useSource } from '@oevery/qysg-source-kit/ui'
import { useRef } from 'preact/hooks'

export function ReadingMenu() {
  const dialog = useRef<HTMLDialogElement>(null)
  const { notify } = useSource()
  return (
    <>
      <button onClick={() => dialog.current?.showModal()}>阅读说明</button>
      <Sheet title="阅读说明" dialogRef={dialog}>
        <p>点击书名打开详情。</p>
        <button onClick={() => {
          dialog.current?.close()
          notify('已关闭阅读说明')
        }}
        >
          知道了
        </button>
      </Sheet>
    </>
  )
}
```
