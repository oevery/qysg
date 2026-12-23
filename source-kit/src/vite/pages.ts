import type { SourceMeta } from '../types/source.ts'
import { statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'

export class PageError extends Error {
  constructor(readonly sourceId: string, readonly code: string, readonly page?: string, readonly file?: string, cause?: unknown) {
    super([sourceId, code, page, file].filter(Boolean).join(' '), { cause })
  }
}

export function resolvePages(root: string, file: string, sourceId: string, pages: Record<string, string> = {}) {
  return Object.entries(pages).map(([name, path]) => {
    if (!/^[a-z][\w-]*$/i.test(name))
      throw new PageError(sourceId, 'page.name.invalid', name)
    if (typeof path !== 'string' || !path.startsWith('./'))
      throw new PageError(sourceId, 'page.path.invalid', name)
    const target = resolve(dirname(file), path)
    const local = relative(root, target).replaceAll('\\', '/')
    if (!statSync(target, { throwIfNoEntry: false })?.isFile())
      throw new PageError(sourceId, 'page.entry.not-found', name, local)
    return { name, target, file: local }
  })
}

/** 开发和交付共用页面表。热更新按名称绑定，避免依赖对象枚举顺序。 */
export function pageEntry(entries: ReturnType<typeof resolvePages>, { id, name, url }: SourceMeta, userAgent: string, mountPath: string, dev = false) {
  const imports = entries.map(({ target }, i) => `import Page${i} from ${JSON.stringify(target)}`)
  const registry = entries.map(({ name }, i) => `${JSON.stringify(name)}: Page${i}`)
  const updates = dev
    ? entries.map(({ name, target }) => `
    import.meta.hot.accept(${JSON.stringify(target)}, module => {
      if (module && document.getElementById('qysg-page')?.dataset.page === ${JSON.stringify(name)}) {
        pages[${JSON.stringify(name)}] = module.default
        start()
      }
    })`).join('\n')
    : ''
  return `
    ${imports.join('\n')}
    import { mount } from ${JSON.stringify(mountPath)}
    const pages = {${registry.join(',')}}
    const start = () => mount(pages, ${JSON.stringify({ id, name, url })}, ${JSON.stringify(userAgent)})
    start()
    ${updates}
  `
}
