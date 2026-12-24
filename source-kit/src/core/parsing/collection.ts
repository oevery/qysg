import type { Q, SourceContext } from '../../types/index.ts'

export type ListScope = { items: string } & (
  | { container: string, within?: string }
  | { container?: never, within: string }
)

/** 保留 SDK 节点的完整查询类型，也接受以 Q 实现的自定义包装。 */
export interface ListRoot<Item extends Q> {
  find: (selector: string) => ListRoot<Item>
  findAll: (selector: string) => Item[]
  exists: Q['exists']
}

export function listItems<Item extends Q>(
  ctx: Pick<SourceContext, 'require'>,
  document: ListRoot<Item>,
  { container, within, items }: ListScope,
  field: string,
) {
  const scope = within === undefined
    ? document
    : document.find(within)
  ctx.require(scope.exists() && (container === undefined || document.find(container).exists()), field)
  return scope.findAll(items)
}
