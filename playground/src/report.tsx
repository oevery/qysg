import { useSource } from '@oevery/qysg-source-kit/ui'

export default function Report() {
  const { input } = useSource()
  return (
    <>
      <h1 class="qysg-title">轻悦 UI 探测 V5 · UTC</h1>
      <pre style={{ whiteSpace: 'pre-wrap' }}>
        {Array.isArray(input) && input.length
          ? input.join('\n')
          : '请先打开一个测试页面。'}
      </pre>
    </>
  )
}
