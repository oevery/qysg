import type { PageContext, PageEntry, SearchOptions } from '@oevery/qysg-source-kit/ui'
import { accordion, actionSheet, badge, bookCard, button, card, chip, choices, dialog, divider, empty, field, form, grid, input, libraryPage, meta, paragraph, row, section, select, sheet, skeleton, stack, tabs, textarea, title, toast, toggle, toolbar } from '@oevery/qysg-source-kit/ui'
import { books, categories, trace } from '../data.ts'

function components(ctx: PageContext) {
  const { root } = ctx
  root.innerHTML = [
    title('组件预览'),
    tabs([
      {
        id: 'content',
        label: '内容',
        content: [
          section('书籍卡片', bookCard({ ...books[0], name: '云海来信 · 写给沿海每一座无人灯塔的最后一封长信' })),
          card(stack([
            row([
              title('阅读进度'),
              badge('连载中'),
            ]),
            meta('第一章 来信 · 读至 65%'),
            divider(),
            accordion('展开摘记', paragraph('雨停了。')),
          ])),
          grid([
            chip('已选', 'toggle', true),
            chip('备选', 'toggle'),
          ]),
        ],
      },
      {
        id: 'form',
        label: '表单',
        content: form([
          field('昵称', input({ name: 'name', placeholder: '输入昵称' })),
          field('排序', select({
            name: 'order',
            label: '排序',
            options: { new: '最新', hot: '热门' },
          })),
          field('多选', choices('tags', { a: '幻想', b: '科幻', c: '历史' }, ['a'])),
          field('摘记', textarea('notes')),
          toggle({ name: 'notice', label: '更新提醒', checked: true }),
        ]),
      },
      {
        id: 'feedback',
        label: '反馈',
        content: [
          section('加载与空状态', [
            skeleton(),
            empty('暂无收藏'),
          ]),
          toolbar([
            button('打开抽屉', { action: 'sheet' }),
            button('轻提示', { action: 'toast' }),
          ]),
          toolbar([
            button('对话框', { action: 'prompt' }),
            button('操作菜单', { action: 'menu' }),
          ]),
          section('原生交互', button('搜索「云海」', { action: 'native' })),
        ],
      },
    ]),
    sheet('demo', '显示选项', field('单选', choices('layout', { a: '列表', b: '网格' }, 'a'))),
    dialog('prompt', '阅读进度', paragraph('第一章 · 已读 65%')),
    actionSheet('menu', '选择阅读方式', [
      { value: 'day', label: '日间阅读' },
      { value: 'night', label: '夜间阅读' },
    ]),
  ].join('')
  const menu = root.querySelector<HTMLDialogElement>('#menu')!
  menu.onclose = () => {
    if (menu.returnValue) {
      toast(menu.returnValue === 'day'
        ? '已选择日间阅读'
        : '已选择夜间阅读')
    }
  }
  root.onclick = (event) => {
    const target = (event.target as Element).closest('button')
    if (target?.dataset.book)
      void ctx.openBook(target.dataset.book).catch(() => toast('打开书籍失败'))
    switch (target?.dataset.action) {
      case 'toggle':
        target.setAttribute('aria-pressed', String(target.getAttribute('aria-pressed') !== 'true'))
        break
      case 'prompt':
        root.querySelector<HTMLDialogElement>('#prompt')!.showModal()
        break
      case 'menu':
        menu.returnValue = ''
        menu.showModal()
        break
      case 'sheet':
        root.querySelector<HTMLDialogElement>('#demo')!.showModal()
        break
      case 'toast':
        toast('已完成')
        break
      case 'native':
        void ctx.searchBooks('云海').catch(() => toast('原生搜索未响应'))
    }
  }
}

const entry: PageEntry = async (ctx) => {
  const { input, cache } = ctx
  let queue = Promise.resolve()
  function log(message: string) {
    queue = queue.then(() => trace(cache, '页', message)).catch(() => {})
  }
  const layout = await cache.get('默认布局').catch(() => null)
  log(`${input} 启动 · ${layout === '网格'
    ? '网格'
    : '列表'}`)
  if (input === 'components')
    return components(ctx)

  let fail = input === 'retry'
  const mode: SearchOptions['mode'] = input === 'partial'
    ? ['category', 'sort']
    : input === 'independent'
      ? 'independent'
      : 'combined'
  const search: SearchOptions = {
    scopes: { title: '书名', author: '作者' },
    authorScope: 'author',
    placeholder: '试试「云海」',
    history: true,
    mode,
    only: input === 'search',
  }
  const only = input === 'search'
  const labels: Record<string, string> = {
    combined: '探索书库',
    independent: '独立搜索',
    partial: '部分组合',
    library: '分类书库',
    search: '搜索作品',
    retry: '翻页重试',
  }
  const mount = libraryPage({
    header: toolbar([
      title(labels[input]),
      meta('离线样书'),
    ]),
    search: input === 'library'
      ? undefined
      : search,
    filters: only
      ? []
      : [
          {
            key: 'category',
            label: '分类',
            options: {
              all: '全部',
              ...Object.fromEntries(categories.map(name => [name, name])),
            },
          },
          {
            key: 'words',
            label: '字数',
            options: {
              all: '不限',
              short: '50 万以下',
              middle: '50–100 万',
              long: '100 万以上',
            },
          },
          {
            key: 'status',
            label: '状态',
            options: { all: '不限', serial: '连载中', done: '已完本' },
          },
        ],
    sort: only
      ? undefined
      : {
          label: '排序',
          options: { updated: '最近更新', words: '字数最多', new: '最新入库' },
        },
    grid: layout === '网格',
    async load(_ctx, { keyword, scope, filters, sort, page }) {
      log(`${scope} P${page} ${sort ?? ''} ${Object.values(filters).join('/')}`)
      await new Promise(resolve => setTimeout(resolve, input === 'retry'
        ? 800
        : 350))
      if (fail && page === 2) {
        fail = false
        log('模拟 P2 失败')
        throw new Error('retry')
      }
      const { category, words, status } = filters
      const list = books.filter((book) => {
        const count = Number(book.wordCount)
        return (scope === 'author'
          ? book.author
          : book.name).includes(keyword)
        && (!category || category === 'all' || book.kind === category)
        && (!status || status === 'all' || book.status === (status === 'done'
          ? '已完本'
          : '连载中'))
        && (!words || words === 'all' || (words === 'short'
          ? count < 500000
          : words === 'long'
            ? count >= 1000000
            : count >= 500000 && count < 1000000))
      })
      if (sort === 'words')
        list.sort((a, b) => Number(b.wordCount) - Number(a.wordCount))
      if (sort === 'new')
        list.reverse()
      log(`P${page} 匹配 ${list.length} 本`)
      // 后续页故意重叠一本，验证按 bookUrl 去重。
      return {
        items: list.slice(Math.max(0, (page - 1) * 8 - 1), page * 8),
        hasMore: list.length > page * 8,
      }
    },
    async open(ctx, url) {
      log(`打开书籍 ${url.split('/').pop()}`)
      try {
        await ctx.openBook(url)
        log('原生调用返回')
      }
      catch (error) {
        log('原生调用失败')
        throw error
      }
    },
  })
  await mount(ctx)
}
export default entry
