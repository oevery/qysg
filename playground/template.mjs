import { readFileSync } from 'node:fs'

export function renderWorkbench(html) {
  const styles = [
    '../source-kit/src/ui/styles/tokens.css',
    '../source-kit/src/ui/styles/controls.css',
    './workbench.css',
  ].map(path => readFileSync(new URL(path, import.meta.url), 'utf8'))
  return html.replace('<!-- styles -->', () => `<style>${styles.join('\n')}</style>`)
}
