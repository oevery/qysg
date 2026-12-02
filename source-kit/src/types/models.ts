/** 书本信息，由 `search`/`info`/`find` 返回 */
export interface Book {
  /** 书本 URL（唯一标识，不可重复） */
  bookUrl: string
  /** 书本名称 */
  name: string
  /** 作者 */
  author: string
  /** 分类 */
  kind: string
  /**
   * 封面 URL
   *
   * 支持在 URL 后附带 JSON 设置 header：`http://example.com/cover.jpg,{'headers':{'Referer':'...'}}`
   */
  coverUrl: string
  /**
   * 简介
   *
   * 支持 HTML 格式，需在最前面添加 `@html:` 前缀，例如 `@html: <p>这是简介</p>`。
   * 不加前缀则直接显示为纯文本。
   */
  intro: string
  /** 目录页 URL */
  tocUrl: string
  /** 字数 */
  wordCount: string
  /** 书本类别：`0` 小说 / `1` 听书 / `2` 漫画 */
  type: string
  /** 最新章节标题 */
  latestChapterTitle: string
}

/**
 * 章节目录项，由 `chapter` 返回
 *
 * 当 `isVip` 为 `true` 且 `isPay` 为 `false` 时，App 会显示购买按钮。
 */
export interface Chapter {
  /** 章节标题 */
  name: string
  /** 正文 URL（作为 `content` 函数的参数传入） */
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

/**
 * 发现页分类项，由 `getfinds` 返回
 *
 * `url` 和 `js` 只能填一个
 */
export interface Find {
  /** 标题 */
  title: string
  /** 分类 URL */
  url?: string
  /** 要运行的 JS（与 `url` 互斥） */
  js?: string
  /**
   * 类型
   * - `0` — 正常解析发现页
   * - `1` — 用 WebView 打开 URL
   */
  type?: 0 | 1
  /**
   * 布局宽度
   * - `0` — 默认（一行 3 个）
   * - `1` — 一行 2 个
   * - `3` — 一行 1 个
   *
   * 当 `url` 和 `js` 都为空时，按 `width = 3` 处理。
   */
  width?: 0 | 1 | 3
}
