import { BookCard, BookList, Rating, Select, Sheet, Tabs, useSource } from '@oevery/qysg-source-kit/ui'
import { useRef, useState } from 'preact/hooks'
import { books } from '../data.ts'
import styles from './components.module.css'

const orders = [
  '最近更新',
  '字数最多',
  '最新入库',
  '按最近一次阅读所在章节的更新时间排序，未读作品排在最后',
]

function Controls() {
  const [order, setOrder] = useState(orders[0])
  const [progress, setProgress] = useState(65)
  const [invalid, setInvalid] = useState(false)
  const { app, notify } = useSource()
  return (
    <form
      class={styles.stack}
      onReset={() => {
        setOrder(orders[0])
        setProgress(65)
        setInvalid(false)
      }}
      onSubmit={async (event) => {
        event.preventDefault()
        const query = String(new FormData(event.currentTarget).get('query') ?? '').trim()
        if (!query) {
          setInvalid(true)
          event.currentTarget.querySelector('input')?.focus()
          return
        }
        try {
          await app.searchBooks(query)
        }
        catch {
          notify('打开原生搜索失败')
        }
      }}
    >
      <label>
        关键词
        <input type="text" name="query" class="qysg-input" defaultValue="云海" aria-invalid={invalid} onInput={() => setInvalid(false)} />
        {invalid && <span role="alert" class="qysg-error">请输入关键词</span>}
      </label>
      <div class={styles.row}>
        <button type="submit" class="qysg-button">原生搜索</button>
        <button type="reset" class="qysg-link">重置</button>
        <button type="button" class="qysg-button" disabled>已保存</button>
      </div>
      <div class={styles.row}>
        <Select label="排序" options={orders} value={order} onChange={setOrder} />
        <Select label="阅读方向" options={['从左向右']} value="从左向右" onChange={() => {}} disabled />
      </div>
      <div class={styles.row}>
        {['幻想', '悬疑', '科幻'].map(label => (
          <label class="qysg-choice" key={label}>
            <input type="checkbox" defaultChecked={label === '幻想'} />
            {label}
          </label>
        ))}
      </div>
      <div class={styles.row}>
        {['列表', '网格', '瀑布流'].map(label => (
          <label class="qysg-choice" key={label}>
            <input type="radio" name="layout" value={label} defaultChecked={label === '列表'} disabled={label === '瀑布流'} />
            {label}
          </label>
        ))}
      </div>
      <label>
        阅读进度
        {' '}
        {progress}
        %
        <input class="qysg-range" type="range" value={progress} onInput={event => setProgress(event.currentTarget.valueAsNumber)} />
        <progress class="qysg-progress" aria-label="已读比例" value={progress} max={100} />
      </label>
      <div class={styles.row}>
        <Rating value={4.5} />
        <Rating value={8.6} max={10} compact />
        <Rating value={0} />
      </div>
      <details class="qysg-details">
        <summary>阅读位置</summary>
        第一章 · 来信，已读
        {' '}
        {progress}
        %
      </details>
      <label>
        摘记
        <textarea class="qysg-input" rows={3} placeholder="写下阅读感想" />
      </label>
      <label class={styles.row}>
        更新提醒
        <input type="checkbox" role="switch" class="qysg-switch" defaultChecked />
      </label>
    </form>
  )
}

function Content() {
  const { app, notify } = useSource()
  return (
    <BookList
      books={[
        books[0],
        {
          ...books[1],
          name: books[1].name.repeat(10),
          author: books[1].author.repeat(12),
        },
        {
          ...books[2],
          intro: '',
          latestChapterTitle: '',
          author: '',
        },
      ]}
      onAuthor={author => void app.searchBooks(author).catch(() => {
        notify('打开原生搜索失败')
      })}
      card={(book, actions) => book === books[0]
        ? (
            <BookCard book={{ ...book, latestChapterTitle: '' }} {...actions}>
              <small class={styles.reading}>
                <span>
                  最新：
                  {book.latestChapterTitle}
                </span>
                <span>已读 65%</span>
              </small>
            </BookCard>
          )
        : <BookCard book={book} {...actions} />}
    />
  )
}

function Feedback() {
  const { notify } = useSource()
  const sheet = useRef<HTMLDialogElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [state, setState] = useState('加载中')
  return (
    <div class={styles.stack}>
      <div class={styles.row}>
        {['加载中', '空列表', '失败'].map(label => <button class="qysg-button" key={label} aria-pressed={state === label} onClick={() => setState(label)}>{label}</button>)}
      </div>
      {state === '加载中' && <div class="qysg-skeleton" role="status" aria-label="正在加载" />}
      {state === '空列表' && <p class="qysg-status">暂无收藏</p>}
      {state === '失败' && <button class="qysg-link qysg-more" onClick={() => setState('加载中')}>加载失败，点击重试</button>}
      <div class={styles.row}>
        <button class="qysg-button" onClick={() => sheet.current!.showModal()}>操作菜单</button>
        <button class="qysg-button" onClick={() => dialog.current!.showModal()}>对话框</button>
        <button class="qysg-button" onClick={() => notify('摘记已保存')}>轻提示</button>
      </div>
      <Sheet title="选择阅读方式" dialogRef={sheet}>
        <div class={styles.stack}>
          {['日间阅读', '夜间阅读'].map(label => (
            <button
              key={label}
              class="qysg-button"
              onClick={() => {
                sheet.current!.close()
                notify(`已选择${label}`)
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </Sheet>
      <dialog ref={dialog} class={styles.dialog}>
        <form method="dialog" class={styles.stack}>
          第一章 · 来信，已读 65%
          <button class="qysg-button">关闭</button>
        </form>
      </dialog>
    </div>
  )
}

export default function Components() {
  return (
    <>
      <h1 class="qysg-title">组件预览</h1>
      <Tabs items={[
        { id: 'controls', label: '基础控件', content: <Controls /> },
        { id: 'content', label: '内容展示', content: <Content /> },
        { id: 'feedback', label: '交互反馈', content: <Feedback /> },
      ]}
      />
    </>
  )
}
