import type { Input, PageRecord, Result, Route } from './checks.ts'
import { useSource } from '@oevery/qysg-source-kit/ui'
import { useEffect, useRef, useState } from 'preact/hooks'
import { bookAddress, cacheTest, check, environment, failure, key, line, revision, routes, sdk, timed } from './checks.ts'
import { hasBridge, nativeHttp, openNativePage, platform, site, webFetch, xhr } from './host.ts'
import './panel.css'

const loaded = Date.now()
const initial = hasBridge()
const simulator = document.documentElement.dataset.simulator === 'true'
const device = simulator
  ? '离线模拟'
  : platform()
let ready: number | undefined
window.addEventListener('flutterInAppWebViewPlatformReady', () => {
  ready = Date.now() - loaded
}, { once: true })

function Copy({ text, busy = false }: { text: string, busy?: boolean }) {
  const [copied, setCopied] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  async function copy() {
    const area = field.current!
    try {
      await navigator.clipboard.writeText(text)
    }
    catch {
      area.hidden = false
      area.focus()
      area.select()
      area.setSelectionRange(0, text.length)
      if (!document.execCommand?.('copy'))
        return
    }
    area.hidden = true
    setCopied(text)
  }
  return (
    <>
      <button class="qysg-button" disabled={busy} onClick={copy}>
        {!busy && copied === text
          ? '已复制'
          : '复制报告'}
      </button>
      <textarea ref={field} hidden readOnly value={busy ? '' : text} aria-label="长按复制诊断报告" />
    </>
  )
}

function Rows({ rows }: { rows: Result[] }) {
  return (
    <dl>
      {rows.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd class={value.startsWith('通过')
            ? 'good'
            : ''}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Duration() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - loaded) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <p class="duration">
      {`已停留 ${seconds} 秒 · ${seconds < 60
        ? '等到 60 秒'
        : '可打开样书'}`}
      <br />
      打开样书，依次点 E 书评和 H 全屏。
    </p>
  )
}

export default function Panel() {
  const ctx = useSource()
  const input = ctx.input as Input | null
  if (input?.route === 'report') {
    const text = `V3 · ${revision} · ${device} · ${new Date().toISOString()}\n\n${input.report}`
    return (
      <section class="probe">
        <header>
          <h2 class="qysg-title">诊断报告</h2>
          <Copy text={text} />
        </header>
        <pre>{text}</pre>
      </section>
    )
  }
  return <Probe {...input} route={input?.route ?? 'direct'} />
}

function Probe({ route, started, opened, before = [], environment: mainEnvironment }: Input & { route: Route }) {
  const ctx = useSource()
  const main = route === 'main' || route === 'network'
  const same = location.origin === site
  const [dom] = useState(() => mainEnvironment ?? environment(ctx))
  const [at, setAt] = useState(() => new Date().toISOString())
  const [rows, setRows] = useState<Result[]>([])
  const [busy, setBusy] = useState(true)
  const [notice, setNotice] = useState('')
  const title = `V3 · ${revision} · ${device} · ${routes[route]} · ${at}`
  const timing = started && opened
    ? `动作至开页 ${opened - started}ms · 开页至脚本 ${loaded - opened}ms`
    : ''
  const text = [
    title,
    timing,
    ...before.concat(rows, dom).map(line),
  ].filter(Boolean).join('\n')
  const record = JSON.stringify({
    at,
    rows: before.concat(rows),
    environment: dom,
  } satisfies PageRecord)

  useEffect(() => {
    const mounted = hasBridge()
    const base = check(() => new URL(document.baseURI).origin)
    const cache = timed(() => cacheTest(ctx), 2600)
    const timer = setTimeout(async () => {
      const bridge = [
        initial,
        mounted,
        hasBridge(),
      ].map(found => found ? '有' : '无')
      setRows([
        {
          label: '桥接 · 脚本/挂载/1.5s',
          value: bridge.join(' / '),
        },
        {
          label: '就绪事件',
          value: ready === undefined
            ? '启动后未观测'
            : `${ready}ms`,
        },
        {
          label: '页面原点',
          value: same
            ? '站点同源'
            : `${location.protocol} · 跨域`,
        },
        {
          label: 'baseURI',
          value: base === site
            ? '站点同源'
            : base === 'null'
              ? '无站点原点'
              : '其他',
        },
        { label: '页面缓存', value: await cache },
      ])
      setBusy(false)
    }, 1500)
    return () => clearTimeout(timer)
  }, [ctx, same])

  useEffect(() => {
    if (busy)
      return
    let active = true
    void timed(async () => {
      await ctx.cache.set(key(route), record)
      return await ctx.cache.get(key(route)) === record
        ? '已保存本页结果'
        : '记录回读不符'
    }, 2400).then((value) => {
      if (active) {
        setNotice(value.startsWith('已保存')
          ? value
          : `${value}，请直接复制本页`)
      }
    })
    return () => {
      active = false
    }
  }, [busy, ctx, route, record])

  function update(results: Result[]) {
    setAt(new Date().toISOString())
    setNotice('')
    setRows(previous => [
      ...previous.filter(row => !results.some(item => item.label === row.label)),
      ...results,
    ])
    setBusy(false)
  }
  async function compare() {
    setBusy(true)
    const checks = [
      [
        'SDK HTTP',
        () => sdk(ctx),
      ],
      ['原生 http', nativeHttp],
      ['fetch', webFetch],
      ['XHR', xhr],
    ] as const
    update(await Promise.all(checks.map(async ([label, run]) => ({
      label,
      value: simulator && label === 'XHR'
        ? '模拟器跳过'
        : await timed(run),
    }))))
  }
  async function navigate(target: 'addbook' | 'startBrowser') {
    setBusy(true)
    const start = Date.now()
    let result = '待人工确认 · 调用已返回，请核对界面'
    try {
      if (target === 'addbook') {
        await ctx.app.openBook(bookAddress(route === 'related'
          ? 2
          : 1))
      }
      else {
        await openNativePage()
      }
    }
    catch (error) {
      result = failure(error)
    }
    const value = `${result} · ${Date.now() - start}ms`
    update([
      { label: target, value },
    ])
  }

  return (
    <section class="probe">
      <header>
        <h2 class="qysg-title">{routes[route]}</h2>
        <Copy text={text} busy={busy} />
      </header>
      <p>{`${device} · ${revision} · ${new Date(at).toLocaleTimeString()}`}</p>
      {timing && <p>{timing}</p>}
      {route === 'full' && <Duration />}
      {before.length > 0 && <Rows rows={before} />}
      {!main && (
        <div class="controls">
          <button class="qysg-button" disabled={busy} onClick={() => navigate('addbook')}>
            {route === 'related'
              ? '打开第二本书'
              : '打开样书'}
          </button>
          {!simulator && <button class="qysg-button" disabled={busy} onClick={() => navigate('startBrowser')}>原生全屏对照</button>}
          <button class="qysg-button" disabled={busy} onClick={compare}>
            {simulator ? '模拟书评请求' : '联网对照 · AliceSW 公开书评'}
          </button>
        </div>
      )}
      <p role="status">{busy ? '检测中…' : notice}</p>
      <Rows rows={rows} />
      {dom.length > 0 && (
        <details open={main}>
          <summary>{main ? '主源图文解析、编码与存储' : '图文解析、编码与存储'}</summary>
          <Rows rows={dom} />
        </details>
      )}
    </section>
  )
}
