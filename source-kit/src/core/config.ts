import type { ProjectConfig } from '../types/config.ts'

/**
 * 定义 `qysg.config.ts` 的默认导出。CLI 加载时校验配置并补齐默认值。
 *
 * @example
 * ```ts
 * export default defineConfig({
 *   baseUrl: 'https://reader.example.invalid',
 *   sourceDefaults: { author: '示例作者', enabledFind: false },
 * })
 * ```
 */
export function defineConfig(config: ProjectConfig): ProjectConfig {
  return config
}
