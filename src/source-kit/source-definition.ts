import type { SourceDefinition } from '#src/types/source'

/** 纯定义：Node 和浏览器导入均无注册或原生调用。 */
export function defineSource(config: SourceDefinition): SourceDefinition {
  return config
}
