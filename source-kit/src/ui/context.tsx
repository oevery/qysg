import type { PageContext } from '../app/page.ts'
import { createContext } from 'preact'
import { useContext } from 'preact/hooks'

export const SourceContext = createContext<PageContext | null>(null)
export const SourceProvider = SourceContext.Provider

export function useSource() {
  const context = useContext(SourceContext)
  if (!context)
    throw new Error('页面缺少 SourceProvider')
  return context
}
