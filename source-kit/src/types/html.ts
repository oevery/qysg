/** DOM 查询结构契约，不依赖具体包装类或宿主实现。 */
export interface Q {
  /** 取首个匹配项。未命中仍返回可链式调用的 Q，通过 exists() 判断。 */
  find: (selector: string) => Q
  /** 按文档顺序返回全部匹配项，未命中返回空数组。 */
  findAll: (selector: string) => Q[]
  /** 返回去除首尾空白的文本，元素缺失时返回空串。 */
  text: () => string
  /** 按顺序返回首个非空属性原值，全部缺失时返回空串。 */
  attr: (name: string, ...fallbacks: string[]) => string
  /** 相对 baseUrl 解析首个非空属性，默认取 href。 */
  url: (baseUrl: string, name?: string, ...fallbacks: string[]) => string
  /** 是否命中元素。 */
  exists: () => boolean
  /** 返回元素内部 HTML，元素缺失时返回空串。 */
  html: () => string
  /** 底层 DOM 元素。直接修改会影响后续查询。 */
  readonly raw: Element | null
}
