/** DOM 查询结构契约，不依赖具体包装类或宿主实现。 */
export interface Q {
  find: (selector: string) => Q
  findAll: (selector: string) => Q[]
  text: () => string
  attr: (name: string, ...fallbacks: string[]) => string
  url: (baseUrl: string, name?: string, ...fallbacks: string[]) => string
  exists: () => boolean
  html: () => string
  readonly raw: Element | null
}
