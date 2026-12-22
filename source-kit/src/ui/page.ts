import type { Slot } from './fragment.ts'
import { componentStyles } from './components.ts'
import { formStyles } from './form.ts'
import { escape, render } from './fragment.ts'
import { tabScript, tabStyles } from './tabs.ts'

/** 普通半屏与评论页面共用的展示选项。 */
export interface UiPageOptions {
  title: string
  header?: Slot
  footer?: Slot
  /** 仅接受作者代码。脚本在独立半屏运行，无法访问书源闭包。 */
  script?: string
  styles?: string
}

/** 独立半屏文档，默认跟随系统明暗模式。 */
export function page(options: UiPageOptions & { body: Slot }) {
  const { title, header, body, footer, styles = '', script = '' } = options
  const content = render([header, body, footer])
  const client = `${script}\n;${tabScript}`
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title><style>
:root{color-scheme:light dark;--ink:#20312e;--muted:#62746e;--bg:#fff;--line:#e3ebe8;--accent:#10695a;--soft:#eaf5f1}
@media(prefers-color-scheme:dark){:root{--ink:#edf5f1;--muted:#a6bab3;--bg:#151d1d;--line:#30403c;--accent:#7ed7bb;--soft:#203730}}
body{margin:auto;max-width:700px;padding:12px 18px 32px;background:var(--bg);color:var(--ink);font:16px/1.7 system-ui;overflow-wrap:anywhere}
button,select{font:inherit;font-size:14px;color:var(--accent);background:var(--soft);border:0;border-radius:12px;padding:8px 14px;cursor:pointer}
${componentStyles}${formStyles}${tabStyles}
${styles}</style></head><body>${content}
<script type="text/javascript">${client.replace(/<\/script/gi, '<\\/script')}<${'/script'}></body></html>`
}
