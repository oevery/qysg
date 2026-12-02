import type { SourceMeta } from './source.ts'

export type ResolvedMeta = Required<Omit<SourceMeta, 'testSeeds'>>

export interface ProjectConfig {
  BASE_URL: string
  DEFAULT_UA: string
  HOMEPAGE: string
  META_DEFAULTS: ResolvedMeta
  TIMEZONE: string
}
