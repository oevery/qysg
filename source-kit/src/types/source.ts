import type { Book, Chapter, Find } from './models.ts'
import type { SourceContext } from './runtime.ts'

/** 操作输入种子；录制器必须调用源操作，不再消费请求 URL/body 模板。 */
export interface TestSeeds {
  search?: { key?: string, page?: number }
  /** 书籍详情页 URL */
  info?: string
  /** 章节目录 URL */
  chapter?: string
  /** 正文 URL */
  content?: string
  /**
   * 发现页 URL（可含 `{{page}}` 占位符）
   *
   * 仅在明确提供输入时录制该操作，不猜测分类选择
   */
  find?: string
}

/** 书源元数据，描述书源的基本信息和构建选项 */
export interface SourceMeta {
  /** 书源显示名称（如 `"爱丽丝书屋"`） */
  name: string
  /** 书源唯一标识，用作输出文件名（如 `"alicesw"`） */
  id: string
  /** 书源网站主页 URL */
  url: string
  /** 是否加载 jQuery（默认 `false`） */
  jquery?: boolean
  /** 是否启用 CookieJar（默认 `true`） */
  cookieJar?: boolean
  /** 书源分组名称（默认 `""`） */
  group?: string
  /** 需要额外引入的外部脚本 URL 列表 */
  scripts?: string[]
  /** 是否启用书源（默认 `true`） */
  enabled?: boolean
  /** 是否启用发现功能（默认 `true`） */
  enabledFind?: boolean
  /** 是否启用帮助功能（默认 `true`） */
  enabledHelp?: boolean
  /** 是否启用登录功能（默认 `false`） */
  enabledLogin?: boolean
  author?: string
  /** 测试种子数据，用于 `pnpm record` 录制 Fixture（构建时忽略） */
  testSeeds?: TestSeeds
}

/** 源定义拒绝的旧顶层字段；仅约束输入形状，不定义 App 协议签名。 */
type LegacySourceField
  = | 'search' | 'info' | 'chapter' | 'content' | 'getfinds' | 'find'
    | 'getloginurl' | 'login' | 'pay' | 'imagedecrypt'
    | 'shouldOverrideUrlLoading' | 'getttsurl' | 'gethelp'

/** 内部操作返回模型；额外 App 能力在实际迁移时再定义对象契约。 */
export interface SourceMethods {
  search: (key: string, page: number, env?: string) => Promise<Book[]>
  info: (bookUrl: string) => Promise<Book>
  chapter: (tocUrl: string, bookurl?: string) => Promise<Chapter[]>
  content: (url: string, bookurl?: string, index?: number) => Promise<string>
  getfinds: () => Promise<Find[]>
  find: (url: string, page: number) => Promise<Book[]>
  gethelp: () => Promise<string> | string
  getloginurl: () => Promise<string>
  login: () => Promise<boolean>
}

export type SourceOperations = {
  [K in keyof SourceMethods]?: (
    context: SourceContext,
    ...args: Parameters<SourceMethods[K]>
  ) => ReturnType<SourceMethods[K]>
}

export type SourceDefinition = SourceMeta & { operations: SourceOperations } & {
  [K in LegacySourceField]?: never
}
