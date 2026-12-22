import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { SourceDefinitionError } from '../source-kit/source-definition.ts'

export interface SourceEntry {
  id: string
  file: string
}

export function sourceEntries(directory: string, targetId?: string): SourceEntry[] {
  const entries = new Map<string, SourceEntry>()
  const target = targetId?.toLowerCase()
  for (const item of readdirSync(directory, { withFileTypes: true })) {
    const folder = item.isDirectory()
    if (!folder && !item.name.endsWith('.ts'))
      continue
    const id = folder
      ? item.name
      : item.name.slice(0, -3)
    const key = id.toLowerCase()
    if (target !== undefined && key !== target)
      continue
    const file = folder
      ? `${id}/index.ts`
      : item.name
    if (folder && !statSync(join(directory, file), { throwIfNoEntry: false })?.isFile())
      continue
    const previous = entries.get(key)
    if (previous)
      throw new SourceDefinitionError(id, 'source.entry.conflict', `${previous.file} 和 ${file} 中的一个入口`)
    entries.set(key, { id, file })
  }
  return Array.from(entries.values()).sort((a, b) => a.id < b.id
    ? -1
    : 1)
}
