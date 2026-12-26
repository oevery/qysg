import { BookCard, BrowsePage, Segmented, useSelection } from '@oevery/qysg-source-kit/ui'
import { useState } from 'preact/hooks'
import { rankings } from '../books.ts'

const boards = { click: '点击榜', newbook: '新书榜', totalword: '字数榜' }
const periods = { total: '总榜', week: '周榜', month: '月榜' }

export function Rankings({ origin }: { origin: string }) {
  const [board, setBoard] = useState('click')
  const period = useSelection(board === 'click'
    ? periods
    : {}, 'total')
  return (
    <>
      <Segmented label="榜单" options={boards} value={board} onChange={setBoard} />
      {period.control && <Segmented label="周期" {...period.control} />}
      <BrowsePage
        fixedLayout
        queryKey={[board, period.value ?? null]}
        load={ctx => rankings(ctx, origin, board, period.value)}
        card={(book, actions, index) => <BookCard book={book} {...actions} leading={<strong>{index + 1}</strong>} />}
      />
    </>
  )
}
