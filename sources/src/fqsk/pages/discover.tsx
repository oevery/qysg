import { Tabs, useSource } from '@oevery/qysg-source-kit/ui'
import { useEffect, useState } from 'preact/hooks'
import { originFor } from '../routes.ts'
import { Browse } from './browse.tsx'
import { Rankings } from './rankings.tsx'

export default function Discover() {
  const ctx = useSource()
  const input = ctx.input as { tab?: string, category?: string } | null
  const [origin, setOrigin] = useState<string | null>()
  useEffect(() => {
    void originFor(ctx).then(setOrigin, () => setOrigin(null))
  }, [ctx])
  if (origin === undefined)
    return <p class="qysg-status" role="status">加载中…</p>
  if (!origin)
    return <p>请从书源发现页选择线路后重新打开</p>
  return (
    <Tabs
      initial={input?.tab ?? 'browse'}
      restoreScroll
      items={[
        { id: 'browse', label: '找书', content: <Browse origin={origin} category={input?.category} /> },
        { id: 'books', label: '作品榜', content: <Rankings origin={origin} /> },
      ]}
    />
  )
}
