import type { RuntimeServices } from '../types/runtime.ts'
import { escape } from '../presentation/format.ts'

export function pageRenderer(script: string, css: string): NonNullable<RuntimeServices['renderPage']> {
  return (name, { title, input, theme }, target) => {
    const data = escape(JSON.stringify(input ?? null))
    const attributes = target === 'sheet'
      ? ' data-sheet'
      : target
        ? ` data-fullscreen="${escape(target.id)}" data-opened-at="${target.openedAt}"`
        : ''
    return `<!doctype html><html lang="zh-CN" data-theme="${escape(theme?.mode ?? 'auto')}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${escape(title)}</title><style>${css.replace(/<\/style/gi, '<\\/style')}</style></head>
<body><main id="qysg-page" data-page="${escape(name)}" data-input="${data}"${attributes}></main>
<script type="text/javascript">${script.replace(/<\/script/gi, '<\\/script')}<${'/script'}></body></html>`
  }
}
