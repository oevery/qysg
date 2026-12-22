import type { PageContext, PageEntry } from './entry.ts'
import type { FilterGroup, HistoryEntry, SearchOptions } from './filters.ts'
import type { Slot } from './fragment.ts'
import type { LibraryBook, ResultPage } from './results.ts'
import { button, empty, title } from './components.ts'
import { toast } from './controls.ts'
import { filterBar, filterSheet, initialValue, searchBar, searchHistory } from './filters.ts'
import { render } from './fragment.ts'
import { bookCard, createPager, resultFooter } from './results.ts'

export interface LibraryQuery {
  keyword: string
  scope: string
  filters: Record<string, string>
  sort?: string
  page: number
}

export interface LibraryOptions {
  title?: string
  header?: Slot
  footer?: Slot
  search?: SearchOptions
  filters?: readonly FilterGroup[]
  sort?: Omit<FilterGroup, 'key'>
  grid?: boolean
  card?: (book: LibraryBook) => Slot
  load: (ctx: PageContext, query: LibraryQuery) => Promise<ResultPage<LibraryBook>>
  open?: (ctx: PageContext, url: string) => Promise<void>
}

export function libraryPage(options: LibraryOptions): PageEntry {
  return ctx => mountLibrary(ctx, options)
}

export async function mountLibrary(ctx: PageContext, options: LibraryOptions) {
  const root = document.createElement('div')
  ctx.root.replaceChildren(root)
  const { search, filters = [], sort } = options
  const groups = [...filters]
  if (sort)
    groups.push({ ...sort, key: 'sort' })
  if (filters.some(group => !group.key || group.key === 'sort') || new Set(groups.map(group => group.key)).size !== groups.length)
    throw new TypeError('filter.key')
  const defaults = Object.fromEntries(groups.map(group => [
    group.key,
    initialValue(group),
  ]))
  const mode = search?.mode ?? 'combined'
  const historyKey = typeof search?.history === 'string'
    ? search.history
    : 'qysg.library.history'
  const scopes = search?.scopes ?? { title: '书名' }
  if (search?.authorScope && !Object.hasOwn(scopes, search.authorScope))
    throw new TypeError('search.authorScope')
  let history: HistoryEntry[] = []
  let saving = Promise.resolve()
  let grid = options.grid ?? false

  root.innerHTML = `${render(options.header ?? title(options.title ?? '书库'))}
    <div class="library-head">${search
      ? searchBar(search)
      : ''}
      <div data-history hidden></div><div data-filters></div>
    </div>
    <div class="library-stats"><small aria-live="polite"></small>${button('刷新', { action: 'refresh' })}</div>
    <div data-results></div><div data-dialog></div>${render(options.footer)}`
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const input = get<HTMLInputElement>('.query [name=keyword]')
  const scope = get<HTMLSelectElement>('.query [name=scope]')
  const recent = get('[data-history]')
  const results = get('[data-results]')
  const stats = get('.library-stats')
  const dialog = get('[data-dialog]')

  function session(keyword: string, field: string, values: Record<string, string>) {
    const active = groups.filter(group => !keyword || mode === 'combined' || (mode !== 'independent' && mode.includes(group.key)))
    const visible = active.filter(group => group.key !== 'sort')
    const order = active.find(group => group.key === 'sort')
    const selected = Object.fromEntries(visible.map(({ key }) => [key, values[key]]))
    const pager = createPager<LibraryBook>(page => options.load(ctx, {
      keyword,
      scope: field,
      page,
      filters: { ...selected },
      sort: order ? values.sort : undefined,
    }), book => book.bookUrl)
    return {
      keyword,
      field,
      values,
      visible,
      order,
      pager,
      scroll: 0,
    }
  }
  let current = session('', scope?.value ?? '', defaults)
  let saved: typeof current | undefined

  function drawBar() {
    const { visible, values, order } = current
    get('[data-filters]').innerHTML = filterBar(visible, values, order, button(grid ? '列表' : '网格', { action: 'layout' }))
  }

  const card = options.card ?? (book => bookCard(book, { authorSearch: !!search?.authorScope }))
  let rendered: typeof current | undefined
  let count = 0
  function draw() {
    const { pager, keyword } = current
    stats.hidden = !!search?.only && !keyword
    if (stats.hidden) {
      rendered = undefined
      results.innerHTML = empty('输入关键词开始搜索')
      return
    }
    stats.querySelector('small')!.textContent = pager.page
      ? `${pager.items.length} 本 · 第 ${pager.page} 页${keyword
        ? ` · ${keyword}`
        : ''}`
      : pager.loading ? '正在查找…' : ''
    // 加载下一页时保留已有卡片、封面和插槽状态。
    if (rendered !== current) {
      results.innerHTML = '<div class="books"></div><div class="results-end" role="status"></div>'
      count = 0
      rendered = current
    }
    const container = results.firstElementChild!
    container.classList.toggle('tiles', grid)
    const items = pager.items
    if (items.length > count) {
      container.insertAdjacentHTML('beforeend', render(items.slice(count).map(book => card(book))))
      count = items.length
    }
    results.lastElementChild!.innerHTML = resultFooter(pager)
  }

  async function load(refresh = false) {
    const { pager, keyword } = current
    if (search?.only && !keyword) {
      draw()
      return
    }
    if (pager.loading)
      return
    const pending = refresh
      ? pager.refresh()
      : pager.next()
    draw()
    await pending
    if (pager !== current.pager)
      return
    if (refresh && !pager.failed)
      rendered = undefined
    draw()
  }

  function apply(values: Record<string, string>) {
    current = session(current.keyword, current.field, values)
    drawBar()
    window.scrollTo(0, 0)
    void load()
  }

  function remember(entries: HistoryEntry[]) {
    if (!search?.history)
      return
    history = entries.slice(0, 10)
    recent.innerHTML = searchHistory(history, scopes)
    const data = JSON.stringify(history)
    saving = saving.then(async () => {
      await ctx.cache.set(historyKey, data)
    }).catch(() => toast('搜索记录仅在本页有效'))
  }

  function submit() {
    const word = input.value.trim()
    recent.hidden = !!word || !search?.only
    input.blur()
    if (word === current.keyword && (!word || current.field === scope.value)) {
      if (current.pager.failed)
        void load()
      return
    }
    if (word) {
      remember([
        { word, scope: scope.value },
        ...history.filter(item => item.word !== word || item.scope !== scope.value),
      ])
    }
    if (!word && saved) {
      current = saved
      saved = undefined
      drawBar()
      draw()
      window.scrollTo(0, current.scroll)
      return
    }
    if (word && !current.keyword && mode === 'independent') {
      saved = current
      saved.scroll = window.scrollY
    }
    current = session(word, scope.value, current.values)
    drawBar()
    window.scrollTo(0, 0)
    void load()
  }

  function showFilters() {
    const fields = current.order
      ? [...current.visible, current.order]
      : current.visible
    dialog.innerHTML = filterSheet(fields, current.values)
    get<HTMLDialogElement>('#filters').showModal()
  }

  if (search) {
    input.form!.onsubmit = (event) => {
      event.preventDefault()
      submit()
    }
    input.onfocus = () => {
      recent.hidden = false
    }
    input.oninput = () => {
      if (!input.value && current.keyword)
        submit()
    }
    scope.onchange = () => {
      if (input.value.trim())
        submit()
    }
    root.addEventListener('click', (event) => {
      if (!(event.target as Element).closest('.query,.history') && !search.only)
        recent.hidden = true
    })
  }

  get('[data-filters]').onchange = (event) => {
    apply({ ...current.values, sort: (event.target as HTMLSelectElement).value })
  }
  const actions: Record<string, () => void> = {
    more: () => void load(),
    refresh: () => void load(true),
    layout() {
      grid = !grid
      drawBar()
      draw()
    },
    filters: showFilters,
    reset() {
      for (const el of dialog.querySelectorAll<HTMLInputElement>('input'))
        el.checked = el.value === defaults[el.name]
    },
    apply() {
      const form = get<HTMLFormElement>('#filters .fields')
      const values = Object.fromEntries(new FormData(form)) as Record<string, string>
      get<HTMLDialogElement>('#filters').close()
      if (Object.entries(values).some(([key, value]) => current.values[key] !== value)) {
        apply({
          ...current.values,
          ...values,
        })
      }
    },
    clear() {
      input.value = ''
      submit()
    },
    forget: () => remember([]),
  }
  results.addEventListener('error', (event) => {
    if (event.target instanceof HTMLImageElement && event.target.closest('.cover'))
      event.target.remove()
  }, true)
  let opening = false
  root.addEventListener('click', async (event) => {
    const target = (event.target as Element).closest('button')
    if (!target)
      return
    const { action, book, author, historyIndex, remove, reset } = target.dataset
    if (book && !opening) {
      opening = true
      const waiting = setTimeout(toast, 1500, '正在打开书籍…')
      try {
        if (options.open)
          await options.open(ctx, book)
        else
          await ctx.openBook(book)
      }
      catch {
        toast('打开书籍失败，请重试')
      }
      finally {
        clearTimeout(waiting)
        opening = false
      }
    }
    else if (author && search?.authorScope) {
      scope.value = search.authorScope
      input.value = author
      submit()
    }
    else if (historyIndex !== undefined) {
      const item = history[Number(historyIndex)]
      input.value = item.word
      scope.value = item.scope
      submit()
    }
    else if (remove !== undefined) {
      remember(history.filter((_, index) => index !== Number(remove)))
    }
    else if (reset !== undefined) {
      apply({ ...current.values, [reset]: defaults[reset] })
    }
    else if (action && Object.hasOwn(actions, action)) {
      actions[action]()
    }
  })
  drawBar()
  void load()
  if (search?.history) {
    recent.hidden = !search.only
    try {
      const data: unknown = JSON.parse(await ctx.cache.get(historyKey) ?? '[]')
      if (!history.length && Array.isArray(data)) {
        history = data.filter(item => typeof item?.word === 'string' && typeof item.scope === 'string' && Object.hasOwn(scopes, item.scope)).slice(0, 10)
        recent.innerHTML = searchHistory(history, scopes)
      }
    }
    catch {
      // 缓存不可用时仍允许搜索。
    }
  }
}
