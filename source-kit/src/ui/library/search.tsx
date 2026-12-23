import type { JSX } from 'preact'
import type { useLibrary } from './use-library.ts'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Select } from '../select.tsx'
import styles from './library.module.css'

export function SearchBar({ library }: { library: ReturnType<typeof useLibrary> }) {
  const { search, scopes, draft, setDraft, keyword, scope, select, history, historyError, removeHistory, clearHistory } = library
  const [focused, setFocused] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function outside(event: Event) {
      if (!container.current?.contains(event.target as Node))
        setFocused(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [])
  function submit(word: string, field: string) {
    setFocused(false)
    input.current!.blur()
    library.submit(word, field)
  }
  function onSubmit(event: JSX.TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    submit(input.current!.value.trim(), scope)
  }
  return (
    <div
      class={styles.search}
      ref={container}
      onFocusOut={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setFocused(false)
      }}
    >
      <form role="search" class={styles.query} onSubmit={onSubmit}>
        <Select name="scope" label="搜索范围" options={scopes} value={scope} onChange={field => submit(input.current!.value.trim(), field)} />
        <input
          ref={input}
          type="search"
          autoComplete="off"
          value={draft}
          enterKeyHint="search"
          name="keyword"
          aria-label="关键词"
          placeholder={search?.placeholder ?? '搜索书籍'}
          onFocus={() => setFocused(true)}
          onInput={(event) => {
            setDraft(event.currentTarget.value)
            if (!event.currentTarget.value && keyword)
              select('', scope)
          }}
        />
        {draft && (
          <button
            class="qysg-link"
            type="button"
            aria-label="清除关键词"
            onClick={() => {
              submit('', scope)
            }}
          >
            ×
          </button>
        )}
        <button type="submit" aria-label="搜索" class="qysg-link"><span class={styles.magnifier} /></button>
      </form>
      {(focused || (search?.only && !keyword)) && (history.length > 0 || historyError) && (
        <div class={styles.history} onPointerDown={event => event.preventDefault()}>
          {historyError && <small class="qysg-error" role="status">{historyError}</small>}
          {history.map(item => (
            <span key={JSON.stringify([item.scope, item.word])}>
              <button class="qysg-link" onClick={() => submit(item.word, item.scope)}>
                {scopes[item.scope]}
                {' '}
                ·
                {' '}
                {item.word}
              </button>
              <button class="qysg-link" aria-label={`删除历史记录 ${item.word}`} onClick={() => removeHistory(item)}>×</button>
            </span>
          ))}
          {history.length > 0 && <button class="qysg-link" onClick={clearHistory}>清空历史</button>}
        </div>
      )}
    </div>
  )
}
