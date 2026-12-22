import type { SourceMeta } from './source.ts'

export type ResolvedMeta = Required<SourceMeta>

/** 只包含项目可共享的元数据。源身份和录制种子在各源中定义。 */
export type SourceDefaults = Partial<Omit<ResolvedMeta, 'id' | 'name' | 'url'>>

/** `qysg.config.ts` 的默认导出。 */
export interface ProjectConfig {
  /** 托管 HTML 和订阅 JSON 的 HTTP(S) 根地址，可包含路径前缀，须省略查询串、片段和凭据。 */
  baseUrl: string
  /** 托管服务支持无后缀 HTML 路径时启用。默认保留 .html 文件名。 */
  cleanUrls?: boolean
  /** App 请求、Node 命令和回放匹配使用的默认 UA。显式请求头优先。 */
  defaultUserAgent?: string
  /** App 默认帮助及导入页使用的项目主页。缺省为空。 */
  homepage?: string
  /** 构建时间使用的时区，默认为 `Asia/Shanghai`。 */
  timezone?: string
  /** 仅填写项目需要覆盖的元数据。书源可以显式覆盖标量，脚本按书源在前、项目在后合并。 */
  sourceDefaults?: SourceDefaults
}
