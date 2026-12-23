import type { PageRequest } from '../types/runtime.ts'
import { escape } from '../presentation/format.ts'

export function pageRenderer(script: string, css: string) {
  return (name: string, { title, input, theme }: PageRequest) => {
    const data = escape(JSON.stringify(input ?? null))
    return `<!doctype html><html lang="zh-CN" data-theme="${escape(theme?.mode ?? 'auto')}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${escape(title)}</title><style>${css.replace(/<\/style/gi, '<\\/style')}</style></head>
<body><main id="qysg-page" data-page="${escape(name)}" data-input="${data}"></main>
<script type="text/javascript">${script.replace(/<\/script/gi, '<\\/script')}<${'/script'}></body></html>`
  }
}
