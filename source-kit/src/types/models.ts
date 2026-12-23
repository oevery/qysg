/** 封面和正文可共用的图片引用。 */
export interface ImageReference {
  url: string
  headers?: Record<string, string>
  /** App 点击正文图片时执行的书源脚本。 */
  js?: string
  /** 需要实现 `operations.decryptImage`。默认不解密。 */
  imageDecode?: boolean
}

/** `search`、`getBook`、`browse` 返回的书籍信息。 */
export interface Book {
  /** 书本 URL（唯一标识，不可重复） */
  bookUrl: string
  /** 书本名称 */
  name: string
  /** 作者 */
  author: string
  /** 分类 */
  kind: string
  /** 封面地址，可通过图片引用携带请求头或解密选项。 */
  coverUrl: string | ImageReference
  /** 直接传入纯文本，或用 `{ html }` 提供 HTML 简介。 */
  intro: string | { html: string }
  /** 目录页 URL */
  tocUrl: string
  /** 字数 */
  wordCount: string
  /** App 文档中的类别包括 `'0'` 小说、`'1'` 听书、`'2'` 漫画和 `'4'` 视频。 */
  type: string
  /** 最新章节标题 */
  latestChapterTitle: string
  /** App 规则中的书籍下载地址。 */
  downloadUrls?: string
}

/**
 * 章节目录项，由 `getChapters` 返回
 *
 * 当 `isVip` 为 `true` 且 `isPay` 为 `false` 时，App 会显示购买按钮。
 */
export interface Chapter {
  /** 章节标题 */
  name: string
  /** 正文地址或书源自定义标识，传入 `getContent`。 */
  chapterId: string
  /** 章节索引 */
  index: number
  /** 是否需要付费 */
  isPay: boolean
  /** 是否是 VIP */
  isVip: boolean
  /** 是否是卷名（卷名为分隔标题，不可点击） */
  isVolume: boolean
  /** 小标题 */
  tag: string
}

interface FindAction {
  /** 标题 */
  title: string
  /** 0 为默认布局，1 为半行，3 为整行。实际列数由 App 决定。 */
  width?: 0 | 1 | 3
}

export interface FindControl {
  title: string
  width?: 0 | 1
  /** 使用 /ui 的 action() 关联书源命名动作。 */
  action?: string
  url?: never
  js?: never
  intercept?: never
}

/** `getDiscoveryEntries` 返回的分组标题和操作。 */
export type Find
  = | { kind: 'group', title: string, url?: never, js?: never, intercept?: never, width?: never }
    | (FindAction & { kind: 'list', url: string, js?: never, intercept?: never })
    | (FindAction & { kind: 'script', js: string, url?: never, intercept?: never })
    | (FindAction & {
      kind: 'webview'
      url: string
      js?: never
      /** 需实现 `operations.shouldAllowNavigation`。 */
      intercept?: boolean
    })
    | (FindControl & { kind: 'select', options: readonly string[], default: string })
    | (FindControl & { kind: 'input', default?: string })
    | (FindControl & { kind: 'button', action: string })
