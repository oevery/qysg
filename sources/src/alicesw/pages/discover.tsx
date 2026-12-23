import { Tabs, useSource } from '@oevery/qysg-source-kit/ui'
import { Browse } from './browse.tsx'
import { AuthorRankings, BookRankings } from './rankings.tsx'

export default function Discover() {
  const { input } = useSource()
  if (!input || typeof input !== 'object' || !('origin' in input) || typeof input.origin !== 'string' || !/^https:\/\/[^/?#@\s\\]+$/.test(input.origin))
    return <p>请从书源发现页选择线路后重新打开</p>
  const { origin } = input
  const initial = 'tab' in input && typeof input.tab === 'string'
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
