import type { pageRenderer } from '../app/document.ts'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { register } from 'tsx/esm/api'
import { loadProjectConfig } from '../node/config.ts'
import { checkSeeds, importMeta, resolvePhysical } from '../node/inputs.ts'
import { sourceEntries } from '../node/source-entries.ts'
import { compileSource } from './compile.ts'
import { pageEntry, resolvePages } from './pages.ts'

export { qysg } from './plugin.ts'

export interface PreviewSource {
  id: string
  name: string
  pages: string[]
  devEntry: () => string
  compile: () => Promise<{ code: string, renderPage: ReturnType<typeof pageRenderer> }>
}

/** 只读取定义，页面在选中后使用交付编译器生成，操作交给模拟器调用。 */
export async function previewSources(root: string, onError?: (id: string, error: unknown) => void) {
  const scope = register({
    namespace: randomUUID(),
  })
  try {
    const config = await loadProjectConfig(scope.import, root)
    const entries = sourceEntries(join(root, 'src'), undefined, onError)
    const directory = join(root, 'tests/seeds')
    const seeds = new Set(entries.map(({ id }) => resolvePhysical(join(directory, `${id}.ts`))))
    const sources: PreviewSource[] = []
    for (const { id, file } of entries) {
      try {
        const target = join(root, 'src', file)
        const meta = await importMeta(target, scope.import, config.sourceDefaults)
        if (meta.id !== id)
          throw new Error(`书源入口与 id 不一致 ${file}`)
        const pages = resolvePages(root, target, id, meta.pages)
        if (!pages.length)
          continue
        sources.push({
          id,
          name: meta.name,
          pages: pages.map(page => page.name),
          devEntry() {
            return pageEntry(pages, meta, config.defaultUserAgent, '@oevery/qysg-source-kit/ui', true)
          },
          async compile() {
            const output = await compileSource(root, target, meta, {
              author: meta.author,
              homepage: config.homepage,
              userAgent: config.defaultUserAgent,
            })
            checkSeeds(output.inputs, directory, seeds)
            return { code: output.code, renderPage: output.renderPage! }
          },
        })
      }
      catch (error) {
        if (!onError)
          throw error
        onError(id, error)
      }
    }
    return sources
  }
  finally {
    await scope.unregister()
  }
}
