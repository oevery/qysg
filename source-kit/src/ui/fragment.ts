/** 已转义的组件输出，供页面插槽组合。 */
export type Fragment = string & { readonly __html: unique symbol }
export type Slot = Fragment | readonly Slot[] | null | undefined | false | ''

export function escape(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export function render(slot?: Slot): string {
  if (!slot)
    return ''
  return typeof slot === 'string'
    ? slot
    : slot.map(render).join('')
}

/** 原样插入可信 HTML。站点文本请用 text()。 */
export const html = (trusted: string) => trusted as Fragment
export const text = (value: string) => html(escape(value))
