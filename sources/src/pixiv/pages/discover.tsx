import type { AuthorRef, Channel } from '../books.ts'
import type { Board, Card } from '../discovery.ts'
import { createPager, Drilldown, ListStatus, PageHeader, SearchBar, Segmented, Select, Tabs, useBrowse, usePager, useSource } from '@oevery/qysg-source-kit/ui'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { channels, isAuthor, uniqueBooks } from '../books.ts'
import { boards, createSearch, loadFeed } from '../discovery.ts'
import { Author } from './author.tsx'
import styles from './discover.module.css'
import { Works } from './works.tsx'

const languages = {
  'all': '全部语言',
  'zh': '中文',
  'zh-cn': '简体中文',
  'zh-tw': '繁体中文',
  'ja': '日语',
  'en': '英语',
}
const scopes = { s_tc: '作品', s_tag: '标签', s_tag_full: '精确标签' }
const forms = { all: '全部形式', series: '系列', single: '单篇' }
const pages = { all: '全部页数', single: '单页', multiple: '多页' }
const pictures = { all: '全部图片', single: '单图', multiple: '多图' }

interface Query { word: string, scope: string }

function matches(item: Card, channel: Channel, language: string, form: string) {
  if (channel !== 'novel')
    return form === 'all' || (form === 'multiple') === (item.pages > 1)
  if (form !== 'all' && (form === 'series') !== item.series)
    return false
  if (language === 'all')
    return true
  return language === 'zh'
    ? item.language?.startsWith('zh')
    : item.language === language
}

function ChannelView({ channel, active, query, onQuery, feedPosition, openAuthor }: {
  channel: Channel
  active: boolean
  query: Query
  onQuery: (query: Query) => void
  feedPosition: number
  openAuthor: (author: AuthorRef) => void
}) {
  const ctx = useSource()
  const art = channel === 'illust'
  const novel = channel === 'novel'
  const [board, setBoard] = useState<Board>(channel === 'manga'
    ? 'daily'
    : 'discover')
  const [grid, setGrid] = useState(!novel)
  const [feedLanguage, setFeedLanguage] = useState('all')
  const [searchLanguage, setSearchLanguage] = useState('zh')
  const [feedForm, setFeedForm] = useState('all')
  const [searchForm, setSearchForm] = useState('all')
  const feed = useMemo(() => createPager<Card>(
    page => loadFeed(ctx, channel, board, page),
    item => item.workId,
  ), [ctx, channel, board])
  const loadFeedPage = usePager(() => feed)
  useEffect(() => {
    if (active && !query.word && !feed.page && !feed.failed)
      void loadFeedPage()
  }, [active, query.word, feed, loadFeedPage])

  const search = useBrowse<Card>({
    search: {
      scopes,
      placeholder: `搜索${channels[channel]}或标签`,
      history: `pixiv.history.${channel}`,
      only: true,
    },
    queryKey: [searchLanguage],
    load: useMemo(() => createSearch(channel, searchLanguage), [channel, searchLanguage]),
  }, item => item.workId)
  const current = useRef(search)
  current.current = search
  // Tabs 保留同一搜索下各频道的滚动位置。跨搜索状态切换要等列表重新显示后定位。
  useLayoutEffect(() => {
    if (!active)
      return
    const previous = current.current
    const changed = previous.keyword !== query.word || previous.scope !== query.scope
    if (changed)
      previous.select(query.word, query.scope)
    if (query.word && !changed)
      return
    const frame = requestAnimationFrame(() => window.scrollTo(0, query.word ? 0 : feedPosition))
    return () => cancelAnimationFrame(frame)
  }, [active, query, feedPosition])
  function submit(word: string, scope: string) {
    onQuery({ word, scope })
    search.submit(word, scope)
  }
  const searching = !!search.keyword
  const pager = searching ? search.pager : feed
  const load = searching ? search.load : loadFeedPage
  const language = searching ? searchLanguage : feedLanguage
  const form = searching ? searchForm : feedForm
  const items = uniqueBooks(pager.items.filter(item => matches(item, channel, language, form)))
  const controls = (
    <div class={styles.controls}>
      {novel && (
        <Select
          label="语言"
          options={languages}
          value={language}
          onChange={(value) => {
            const change = searching ? setSearchLanguage : setFeedLanguage
            change(value)
            window.scrollTo(0, 0)
          }}
        />
      )}
      <Select
        label={novel ? '作品形式' : '图片数量'}
        options={novel
          ? forms
          : art ? pictures : pages}
        value={form}
        onChange={(value) => {
          const change = searching ? setSearchForm : setFeedForm
          change(value)
          window.scrollTo(0, 0)
        }}
      />
      {pager.page > 0 && (
        <small aria-live="polite">
          {items.length}
          {' '}
          {novel
            ? '本'
            : art ? '件' : '部'}
        </small>
      )}
    </div>
  )
  return (
    <>
      <div class={styles.sticky}>
        <SearchBar browse={{
          ...search,
          search: { ...search.search, only: false },
          submit,
          select: submit,
        }}
        />
        <PageHeader
          loading={pager.loading}
          onRefresh={() => load(true)}
          leading={searching
            ? controls
            : (
                <Segmented
                  label="栏目"
                  options={boards}
                  value={board}
                  onChange={(value) => {
                    setBoard(value as Board)
                    window.scrollTo(0, 0)
                  }}
                />
              )}
          actions={!art && (
            <button type="button" class="qysg-link" onClick={() => setGrid(!grid)}>{grid ? '列表' : '网格'}</button>
          )}
        >
          {!searching && controls}
        </PageHeader>
      </div>
      <Works channel={channel} items={items} grid={grid} openAuthor={openAuthor} searchTag={tag => submit(tag, 's_tag_full')} />
      {!items.length && pager.page > 0 && (pager.hasMore || pager.items.length > 0) && <p class="qysg-status">已加载的作品中没有符合筛选的结果</p>}
      <ListStatus
        pager={pager}
        load={load}
        empty={searching && novel && language !== 'all'
          ? '没有找到作品，可切换到全部语言重试'
          : '没有找到作品'}
      />
    </>
  )
}

export default function Discover() {
  const { input } = useSource()
  const options = input as { tab?: string, author?: unknown } | null
  if (isAuthor(options?.author))
    return <Author author={options.author} />
  return (
    <Drilldown<AuthorRef> detail={author => <Author author={author} />}>
      {open => <Home tab={options?.tab} openAuthor={open} />}
    </Drilldown>
  )
}

function Home({ tab, openAuthor }: { tab?: string, openAuthor: (author: AuthorRef) => void }) {
  const [active, setActive] = useState(tab && Object.hasOwn(channels, tab)
    ? tab
    : 'novel')
  const [query, setQuery] = useState<Query>({ word: '', scope: 's_tc' })
  const positions = useRef(new Map<string, number>())
  function rememberFeed() {
    if (!query.word)
      positions.current.set(active, window.scrollY)
  }
  return (
    <Tabs
      restoreScroll
      active={active}
      onSelect={(id) => {
        rememberFeed()
        setActive(id)
      }}
      items={Object.entries(channels).map(([id, label]) => ({
        id,
        label,
        content: (
          <ChannelView
            openAuthor={openAuthor}
            channel={id as Channel}
            active={active === id}
            query={query}
            feedPosition={positions.current.get(id) ?? 0}
            onQuery={(next) => {
              rememberFeed()
              setQuery(next)
            }}
          />
        ),
      }))}
    />
  )
}
