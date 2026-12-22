import type { Slot } from './fragment.ts'
import { componentStyles } from './components.ts'
import { controlStyles } from './controls.ts'
import { filterStyles } from './filters.ts'
import { formStyles } from './form.ts'
import { escape, render } from './fragment.ts'
import { resultStyles } from './results.ts'
import { tabScript, tabStyles } from './tabs.ts'

/** 所有独立页面共用的展示选项。 */
export interface UiTheme {
  mode?: 'auto' | 'light' | 'dark'
  accent?: string
  darkAccent?: string
  radius?: number
  density?: 'comfortable' | 'compact'
}

function themeStyles(theme: UiTheme = {}) {
  const color = (value: string | undefined, fallback: string) =>
    value && /^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(value)
      ? value
      : fallback
  const radius = Number.isFinite(theme.radius)
    ? Math.max(0, theme.radius!)
    : 16
  const dark = `:root{color-scheme:dark;--error:#ff9981;--ink:#edf5f1;--muted:#a6bab3;--bg:#121a19;--surface:#1a2523;--line:#30403c;--accent:${color(theme.darkAccent, '#93dbc3')};--soft:#243632}`
  const light = `:root{color-scheme:light;--error:#ae351e;--ink:#20312e;--muted:#62746e;--bg:#f7faf9;--surface:#fff;--line:#dde7e3;--accent:${color(theme.accent, '#17654e')};--soft:#e6f1ec}`
  const palette = theme.mode === 'dark'
    ? dark
    : theme.mode === 'light'
      ? light
      : `${light}@media(prefers-color-scheme:dark){${dark}}`
  return `${palette}:root{--gap:${theme.density === 'compact'
    ? 8
    : 14}px;--radius:${radius}px;--inset:clamp(12px,4vw,24px)}`
}

export interface UiPageOptions {
  theme?: UiTheme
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
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${escape(title)}</title><style>
${themeStyles(options.theme)}
body{margin:auto;max-width:700px;padding:calc(var(--gap) + env(safe-area-inset-top)) max(var(--inset),env(safe-area-inset-right)) calc(32px + env(safe-area-inset-bottom)) max(var(--inset),env(safe-area-inset-left));background:var(--bg);color:var(--ink);font:16px/1.7 system-ui;overflow-wrap:anywhere}
button,select{font:inherit;font-size:14px;color:var(--accent);background:var(--soft);border:0;border-radius:var(--radius);padding:8px 14px;cursor:pointer}
${componentStyles}${formStyles}${tabStyles}${controlStyles}
${content.includes('qysg-page') || /class="(?:book|books|query|history|row summary)\b/.test(content)
  ? filterStyles + resultStyles
  : ''}
${styles}</style></head><body>${content}
<script type="text/javascript">${client.replace(/<\/script/gi, '<\\/script')}<${'/script'}></body></html>`
}
