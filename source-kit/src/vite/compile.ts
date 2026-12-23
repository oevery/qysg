import type { ResolvedMeta } from '../types/config.ts'
import { isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, parseSync } from 'vite'
import { pageRenderer } from '../app/document.ts'
import { pageEntry, PageError, resolvePages } from './pages.ts'
import { qysg } from './plugin.ts'

function modulePath(name: string, sourceExtension = '.ts') {
  const extension = import.meta.url.endsWith('.ts')
    ? sourceExtension
    : '.js'
  return fileURLToPath(new URL(`../${name}${extension}`, import.meta.url))
}

export async function compileSource(root: string, file: string, meta: ResolvedMeta & { pages?: Record<string, string> }, defaults: { author: string, homepage: string, userAgent: string }) {
  const inputs = new Set<string>()
  async function bundle(entry: string, page = false) {
    function reject(code: string) {
      if (page)
        throw new PageError(meta.id, code)
      throw new Error('主源包含外部依赖或额外资源')
    }
    const result = await build({
      root,
      configFile: false,
      envFile: false,
      publicDir: false,
      logLevel: 'silent',
      plugins: [
        qysg(),
        {
          name: 'qysg:bundle',
          resolveId(id) {
            if (id === 'virtual:qysg')
              return '\0virtual:qysg'
          },
          load(id) {
            if (id === '\0virtual:qysg')
              return entry
          },
          generateBundle() {
            for (const id of this.getModuleIds()) {
              const path = id.split('?')[0]
              if (isAbsolute(path))
                inputs.add(path)
            }
          },
        },
      ],
      build: {
        write: false,
        target: 'es2017',
        cssCodeSplit: false,
        assetsInlineLimit(path) {
          inputs.add(path)
          return true
        },
        modulePreload: false,
        rolldownOptions: {
          input: 'virtual:qysg',
          output: { format: 'iife', codeSplitting: false },
        },
      },
    })
    if (!('output' in result))
      throw new Error('书源应生成单个入口')
    const chunks = result.output.filter(item => item.type === 'chunk')
    const assets = result.output.filter(item => item.type === 'asset')
    if (chunks.length !== 1 || chunks[0].imports.length || chunks[0].dynamicImports.length
      || assets.some(asset => !asset.fileName.endsWith('.css'))) {
      reject('page.external')
    }
    const css = assets.map(asset => asset.source).join('\n')
    if (/@import\s|url\(\s*['"]?(?!['"#]|data:)[^\s)]/i.test(css))
      reject('page.asset')
    if (parseSync('entry.js', chunks[0].code).module.dynamicImports.length)
      reject('page.external')
    return {
      code: chunks[0].code.replace(/<\/script/gi, '<\\/script'),
      css,
    }
  }

  const entries = resolvePages(root, file, meta.id, meta.pages)
  let renderer = ''
  let renderPage: ReturnType<typeof pageRenderer> | undefined
  if (entries.length) {
    const entry = pageEntry(entries, meta, defaults.userAgent, modulePath('ui/mount', '.tsx'))
    const client = await bundle(entry, true).catch((error) => {
      const message = String(error)
      const page = entries.find(item => message.includes(item.file)) ?? (entries.length === 1
        ? entries[0]
        : undefined)
      throw new PageError(meta.id, error instanceof PageError
        ? error.code
        : 'page.compile', page?.name, page?.file, error)
    })
    renderPage = pageRenderer(client.code, client.css)
    renderer = `renderPage: pageRenderer(${JSON.stringify(client.code)}, ${JSON.stringify(client.css)})`
  }
  const main = await bundle(`
    import source from ${JSON.stringify(file)}
    import { installApp } from ${JSON.stringify(modulePath('app/install'))}
    ${renderer
      ? `import { pageRenderer } from ${JSON.stringify(modulePath('app/document'))}`
      : ''}
    installApp(source, ${meta.cookieJar}, { ...${JSON.stringify(defaults)}, ${renderer} })
  `)
  if (main.css)
    throw new Error('主源样式应放在独立页面')
  return {
    code: main.code,
    inputs: [...inputs],
    renderPage,
  }
}
