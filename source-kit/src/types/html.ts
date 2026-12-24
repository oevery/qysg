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

export interface TextOptions {
  /** 只排除当前元素的匹配后代。 */
  exclude?: string
  /** 默认沿用 textContent，paragraphs 用 LF 保留换行与段落。 */
  layout?: 'plain' | 'paragraphs'
}

/** SDK 返回的完整查询对象。只依赖基础查询能力的调用仍可接收结构类型 Q。 */
export interface PageQuery extends Q {
  find: (selector: string) => PageQuery
  findAll: (selector: string) => PageQuery[]
  text: (options?: TextOptions) => string
  /** 只读取直接文本子节点。 */
  ownText: () => string
  /** 按文档顺序匹配 meta 的 property 或 name，返回 content。 */
  meta: (name: string) => string
  matches: (selector: string) => boolean
  /** 从当前元素开始向上查找。 */
  closest: (selector: string) => PageQuery
  /** 创建独立的深副本，可通过 raw 修改。 */
  clone: () => PageQuery
}
