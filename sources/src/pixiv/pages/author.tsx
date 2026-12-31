import type { AuthorRef, Channel } from '../books.ts'
import { createPager, ListStatus, PageHeader, SourceImage, Tabs, usePager, useSource } from '@oevery/qysg-source-kit/ui'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { authorProfile, authorWorks } from '../author.ts'
import { channels, uniqueBooks } from '../books.ts'
import styles from './discover.module.css'
import { Works } from './works.tsx'

async function loadAuthor(ctx: ReturnType<typeof useSource>, id: string, selected: string) {
  const profile = await authorProfile(ctx, id)
  const tabs = (Object.keys(channels) as Channel[]).filter(channel => profile.ids[channel].length)
  const channel = tabs.find(key => key === selected) ?? tabs[0]
  const first = channel && await authorWorks(ctx, profile, channel, 1)
  return { profile, tabs, channel, first }
}

type Snapshot = Awaited<ReturnType<typeof loadAuthor>>

function AuthorWorks({ snapshot, channel, active }: { snapshot: Snapshot, channel: Channel, active: boolean }) {
  const ctx = useSource()
  // 索引分页可能整批不可见，保留批次才能继续翻页。
  const pager = useMemo(() => createPager(async (page) => {
    const result = page === 1 && channel === snapshot.channel
      ? snapshot.first
      : await authorWorks(ctx, snapshot.profile, channel, page)
    return {
      items: [result],
      hasMore: result.hasMore,
    }
  }, batch => String(batch.scanned)), [ctx, snapshot, channel])
  const load = usePager(() => pager)
  useEffect(() => {
    if (active && !pager.page && !pager.failed)
      void load()
  }, [active, pager, load])
  const batches = pager.items
  const scanned = batches.at(-1)?.scanned ?? 0
  const items = uniqueBooks(batches.flatMap(batch => batch.items))
  return (
    <>
      <Works channel={channel} items={items} grid={channel !== 'novel'} />
      {pager.hasMore && scanned > items.length && (
        <p class="qysg-status" role="status">{`已检查 ${scanned} / ${snapshot.profile.ids[channel].length} 篇投稿`}</p>
      )}
      {!items.length && !pager.loading && !pager.failed && !pager.hasMore
        ? <p class="qysg-status">暂无可读作品</p>
        : <ListStatus pager={pager} load={load} empty="暂无作品" />}
    </>
  )
}

export function Author({ author }: { author: AuthorRef }) {
  const ctx = useSource()
  const [selected, setSelected] = useState<string>(author.channel)
  const current = useRef(selected)
  current.current = selected
  // 先取得选中频道首批作品，再一起替换资料和列表。失败时保留全部旧分页。
  const [pager] = useState(() => createPager(async () => ({
    items: [await loadAuthor(ctx, author.id, current.current)],
    hasMore: false,
  }), item => item.profile.id))
  const load = usePager(() => pager)
  useEffect(() => {
    void load()
  }, [load])
  const snapshot = pager.items[0]
  if (!snapshot)
    return <ListStatus pager={pager} load={load} empty="暂无作品" />
  const { profile, tabs } = snapshot
  const active = tabs.find(channel => channel === selected) ?? tabs[0]
  return (
    <>
      <PageHeader
        title={profile.name}
        leading={profile.avatar && (
          <span class={styles.avatar}>
            <SourceImage image={profile.avatar} fallback={profile.name.slice(0, 1)} />
          </span>
        )}
        subtitle={tabs.length === 1 && `${channels[tabs[0]]} · ${profile.ids[tabs[0]].length} 篇投稿`}
        onRefresh={() => load(true)}
        loading={pager.loading}
      >
        {profile.comment && <p class={styles.bio}>{profile.comment}</p>}
      </PageHeader>
      {pager.failed && <ListStatus pager={pager} load={load} empty="" />}
      {tabs.length
        ? (
            <Tabs
              active={active}
              onSelect={setSelected}
              restoreScroll
              items={tabs.map(channel => ({
                id: channel,
                label: `${channels[channel]} ${profile.ids[channel].length}`,
                content: <AuthorWorks channel={channel} snapshot={snapshot} active={channel === active} />,
              }))}
            />
          )
        : <p class="qysg-status">暂无作品</p>}
    </>
  )
}
