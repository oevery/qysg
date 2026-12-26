import { BrowsePage, useSource } from '@oevery/qysg-source-kit/ui'
import { relatedBooks } from '../books.ts'
import { originFor } from '../routes.ts'

export default function Related() {
  const { input } = useSource()
  if (!input || typeof input !== 'object'
    || !('kind' in input) || (input.kind !== 'author' && input.kind !== 'recommendations')
    || !('id' in input) || typeof input.id !== 'string' || !/^\d+$/.test(input.id)) {
    return <p>请从书籍详情重新打开</p>
  }

  const { kind, id } = input
  return (
    <BrowsePage
      load={async ctx => relatedBooks(ctx, await originFor(ctx), kind, id)}
    />
  )
}
