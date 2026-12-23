import { Tabs, useSource } from '@oevery/qysg-source-kit/ui'
import { useEffect, useState } from 'preact/hooks'
import { originFor } from '../routes.ts'
import { Browse } from './browse.tsx'
import { AuthorRankings, BookRankings } from './rankings.tsx'

export default function Discover() {
  const ctx = useSource()
  const { input } = ctx
  const [origin, setOrigin] = useState<string | null>()
  // 发现菜单可能被 App 缓存，每次打开时读取最新线路。
  useEffect(() => {
    void originFor(ctx).then(setOrigin, () => setOrigin(null))
  }, [ctx])
  if (origin === undefined)
    return <p class="qysg-status" role="status">加载中…</p>
  if (!origin)
    return <p>请从书源发现页选择线路后重新打开</p>
  const initial = input && typeof input === 'object' && 'tab' in input && typeof input.tab === 'string'
    ? input.tab
    : 'browse'
  return (
    <Tabs
      initial={initial}
      restoreScroll
      items={[
        { id: 'browse', label: '找书', content: <Browse origin={origin} /> },
        { id: 'books', label: '作品榜', content: <BookRankings origin={origin} /> },
        { id: 'authors', label: '作者榜', content: <AuthorRankings origin={origin} /> },
      ]}
    />
  )
}
