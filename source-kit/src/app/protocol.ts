import type { DebugType } from '../types/index.ts'

/** 原生 text handler 的数值协议只归 App 适配层持有。 */
export type NativeDebugType = 0 | 1 | 2 | 3

export const NATIVE_DEBUG_TYPES = {
  list: 0,
  info: 1,
  chapter: 2,
  content: 3,
} as const satisfies Record<DebugType, NativeDebugType>

/**
 * 登录表单项，由 `getloginurl` 返回（当返回 JSON 数组时）
 *
 * 用户填写完成后 App 会调用 `login()` 函数。
 */
export interface Login {
  /** 标题 */
  name: string
  /** 执行的 JS（仅 `type: "button"` 时生效） */
  action: string
  /** 类型：`"button"` / `"text"` / `"password"` */
  type: 'button' | 'text' | 'password'
}

// ─── 书源函数类型 ────────────────────────────────────────────

/**
 * 书源函数接口，定义了轻悦时光 App 可能调用的所有书源方法。
 * 所有方法均为可选，按需实现即可。
 */
export interface SourceFunctions {
  /**
   * 搜索书籍
   *
   * 如果没有分页，请在 `page >= 2` 时返回 `"[]"`。
   *
   * @param key - 搜索关键词
   * @param page - 页码（从 1 开始）
   * @returns `Book[]` 的 JSON 字符串
   */
  search?: (key: string, page: number, env?: string) => Promise<string>

  /**
   * 获取书籍详情
   *
   * @param bookUrl - 书籍详情页 URL
   * @returns `Book` 的 JSON 字符串
   */
  info?: (bookUrl: string) => Promise<string>

  /**
   * 获取章节目录
   *
   * @param tocUrl - 目录页 URL
   * @returns `Chapter[]` 的 JSON 字符串
   */
  chapter?: (tocUrl: string, bookurl?: string) => Promise<string>

  /**
   * 获取章节正文内容
   *
   * 正文不支持除 `<img>` 以外的 HTML 标签。
   * 图片使用 `<img src="url">` ，可在 src 后附带 JSON 设置 header/解密等。
   * 与文字同行的图片会以段评（小图）显示，独立一行的图片正常显示。
   *
   * @param url - 章节 URL（即 `Chapter.chapterId`）
   * @returns 正文字符串
   */
  content?: (url: string, bookurl?: string, index?: number) => Promise<string>

  /**
   * 获取发现页分类列表
   *
   * @returns `Find[]` 的 JSON 字符串
   */
  getfinds?: () => Promise<string>

  /**
   * 获取发现页书籍列表
   *
   * 如果没有分页，请在 `page >= 2` 时返回 `"[]"`。
   *
   * @param url - 分类 URL
   * @param page - 页码（从 1 开始）
   * @returns `Book[]` 的 JSON 字符串
   */
  find?: (url: string, page: number) => Promise<string>

  /**
   * 获取登录页面 URL 或登录表单配置
   *
   * 返回 `http` 开头的 URL 时，App 会打开 WebView 登录页。
   * 返回 `Login[]` 的 JSON 时，App 会显示弹窗表单，用户提交后调用 `login()`。
   *
   * @returns 登录页 URL 或 `Login[]` 的 JSON 字符串
   */
  getloginurl?: () => Promise<string>

  /** 执行登录逻辑（当 `getloginurl` 返回表单 JSON 时，用户提交后触发） */
  login?: () => Promise<boolean>

  /**
   * 处理付费章节（执行完成后 App 会刷新目录和正文）
   *
   * @param bookUrl - 书籍 URL（即 `Book.bookUrl`）
   * @param url - 付费章节 URL（即 `Chapter.chapterId`）
   */
  pay?: (bookUrl: string, url: string) => Promise<void>

  /**
   * 解密图片内容（漫画书源）
   *
   * 返回值必须是 `List<int>` 格式（能被 `Uint8List.fromList()` 接受）。
   *
   * @param url - 图片 URL（可在 URL 后附带 JSON 参数）
   * @param image - 加密图片的 Base64 字符串
   * @returns 解密后的字节数组
   */
  imagedecrypt?: (url: string, image: string) => Promise<any>

  /**
   * WebView URL 拦截处理
   *
   * 当调用 `flutterBridge.startBrowserWithShouldOverrideUrlLoading()` 时必须实现此函数。
   * 返回 `false` 则取消打开该网页。
   *
   * @param url - 被拦截的 URL
   * @returns 是否允许打开该 URL
   */
  shouldOverrideUrlLoading?: (url: string) => Promise<boolean>

  /**
   * 获取 TTS 语音合成 URL（有声书源）
   *
   * @param speakText - 要朗读的文本
   * @param speechRate - 语速（`1.0` 为正常速度）
   * @returns 语音文件 URL
   */
  getttsurl?: (speakText: string, speechRate: number) => Promise<string>

  /**
   * 获取帮助信息（如联系方式等），App 会以弹窗形式展示
   * @returns 帮助信息字符串
   */
  gethelp?: () => Promise<string> | string
}

// ─── 工厂函数 ────────────────────────────────────────────────

/**
 * App 端可调用的全部书源函数名。
 * App 安装器使用此列表识别可调用函数，类型检查要求列表与接口一致。
 */
export const SOURCE_FUNCTIONS = [
  'search',
  'info',
  'chapter',
  'content',
  'getfinds',
  'find',
  'getloginurl',
  'login',
  'pay',
  'imagedecrypt',
  'shouldOverrideUrlLoading',
  'getttsurl',
  'gethelp',
] as const satisfies readonly (keyof SourceFunctions)[]

/** 书源函数名联合类型 */
export type SourceFunctionName = typeof SOURCE_FUNCTIONS[number]
