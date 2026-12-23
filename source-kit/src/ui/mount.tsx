import type { ComponentType } from 'preact'
import type { SourceMeta } from '../types/source.ts'
import { render } from 'preact'
import { startPage } from '../app/page.ts'
import { SourceProvider } from './context.tsx'
import './styles/base.css'

export function mount(pages: Record<string, ComponentType>, meta: SourceMeta, userAgent: string) {
  return startPage(({ root, ...ctx }) => {
    const name = root.dataset.page!
    if (!Object.hasOwn(pages, name))
      throw new Error('页面不存在')
    const Page = pages[name]
    render(<SourceProvider value={ctx}><Page /></SourceProvider>, root)
    window.onpagehide = (event) => {
      if (!event.persisted)
        render(null, root)
    }
  }, meta, userAgent)
}
