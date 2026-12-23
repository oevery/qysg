import type { Plugin } from 'vite'

export function qysg(options: { devEntry?: (id: string) => string | undefined } = {}): Plugin {
  const entry = /^\/qysg-page\/([a-z0-9]+)\.js(?:\?rev=[a-f0-9]+)?$/i
  return {
    name: 'qysg',
    config: () => ({
      oxc: {
        jsx: { runtime: 'automatic', importSource: 'preact' },
      },
      resolve: {
        dedupe: ['preact'],
      },
    }),
    resolveId(id) {
      if (options.devEntry && entry.test(id))
        return id
    },
    load(id) {
      const match = entry.exec(id)
      if (match)
        return options.devEntry?.(match[1])
    },
  }
}
