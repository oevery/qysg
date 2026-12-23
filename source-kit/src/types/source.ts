import type { Book, Chapter, Find } from './models.ts'
import type { SourceContext } from './runtime.ts'

/** `tests/seeds/<id>.ts` 的默认导出。仅录制显式提供种子的操作。 */
export type TestSeeds = {
  [K in 'search' | 'getBook' | 'getChapters' | 'getContent' | 'browse']?: Parameters<SourceMethods[K]>[0]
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
  /** App 原生 HTTP 的 CookieJar 开关，默认开启。WebView 自行处理 Cookie。 */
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
}

/** App 弹窗表单项。按钮的 `action` 由 App 执行。 */
export interface LoginField {
  name: string
  action?: string
  type: 'button' | 'text' | 'password'
}

/** 登录入口；`null` 表示当前不提供登录。 */
export type LoginEntry = { kind: 'webview', url: string } | { kind: 'form', fields: LoginField[] }

/** 源定义拒绝的旧顶层字段；仅约束输入形状，不定义 App 协议签名。 */
type LegacySourceField
  = | 'search' | 'info' | 'chapter' | 'content' | 'getfinds' | 'find'
    | 'getloginurl' | 'login' | 'pay' | 'imagedecrypt'
    | 'shouldOverrideUrlLoading' | 'getttsurl' | 'gethelp'
    | 'filter' | 'findfilter' | 'callbackjs'

/** 版本 1 场景与录制报告使用的操作名。 */
export type PositionalOperation = 'search' | 'info' | 'chapter' | 'content' | 'getfinds' | 'find' | 'gethelp' | 'getloginurl' | 'login'

/** 作者操作的入参与返回模型。App 适配层负责原生入参和序列化。 */
export interface SourceMethods {
  /** 使用从 1 开始的页码搜索。`env` 保留 App 的原值；无分页时后续页返回空数组。 */
  search: (input: { keyword: string, page: number, env?: string }) => Promise<Book[]>
  /** 返回详情与目录地址。可用 `createBookDetail` 校验书籍标识和必需字段。 */
  getBook: (input: { bookUrl: string }) => Promise<Book>
  /** 返回按阅读顺序排列的章节。App 可能同时提供书籍地址。 */
  getChapters: (input: { tocUrl: string, bookUrl?: string }) => Promise<Chapter[]>
  /** `chapterId` 来自目录项，可以是 URL 或书源定义的标识。 */
  getContent: (input: { chapterId: string, bookUrl?: string, index?: number }) => Promise<string>
  /** 返回发现页分组、列表、脚本、WebView、设置和按钮。 */
  getDiscoveryEntries: () => Promise<Find[]>
  /** 加载发现列表。页码从 1 开始，无后续数据时返回空数组。 */
  browse: (input: { url: string, page: number }) => Promise<Book[]>
  getHelp: () => Promise<string> | string
  /** 返回登录入口。表单提交后 App 调用 `login`，未提供入口时返回 `null`。 */
  getLogin: () => Promise<LoginEntry | null>
  /** 检查站点登录是否有效，成功返回 `true`。表单登录可通过 `ctx.cache.getLoginInfo()` 读取输入。 */
  login: () => Promise<boolean>
  /** 返回筛选页 URL 或 Base64 HTML 的 data URL。返回 `''` 表示当前不提供筛选。 */
  getSearchFilter: () => Promise<string> | string
  /** `url` 是 App 传入的发现地址。返回值与 `getSearchFilter` 相同。 */
  getDiscoveryFilter: (input: { url: string }) => Promise<string> | string
  /** App 拦截回调。返回 `true` 放行 WebView 导航，返回 `false` 取消。 */
  shouldAllowNavigation: (input: { url: string }) => Promise<boolean> | boolean
  /** App 图片回调。`url` 可能附带图片选项。返回解密后的原始字节。 */
  decryptImage: (input: { url: string, imageBase64: string }) => Promise<Uint8Array> | Uint8Array
}

export type SourceOperations<PageName extends string = string> = {
  [K in keyof SourceMethods]?: (
    context: SourceContext<NoInfer<PageName>>,
    ...args: Parameters<SourceMethods[K]>
  ) => ReturnType<SourceMethods[K]>
}

export type SourceDefinition<PageName extends string = string> = SourceMeta & {
  pages?: Record<PageName, string>
  operations: SourceOperations<PageName>
  /** App 就绪前注册。点击可来自缓存正文，使用前请校验输入。 */
  actions?: Record<string, (ctx: SourceContext<NoInfer<PageName>>, input: string) => void | Promise<void>>
  /** 批量录制种子在 `tests/seeds/<id>.ts` 中定义。 */
  testSeeds?: never
} & {
  [K in LegacySourceField | keyof SourceMethods]?: never
}
