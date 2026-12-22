import type { SourceContext } from '@oevery/qysg-source-kit'
import { readContent, SourceError } from '@oevery/qysg-source-kit'
import { action, chapterComments } from '@oevery/qysg-source-kit/ui'

// WebView 只支持同步返回。连续阅读有相邻章节，分页模式只有当前章。
export async function readPage(ctx: SourceContext, url: string, number: string) {
  const script = `(() => {
    if (location.origin + location.pathname !== ${JSON.stringify(url)}) return '{}'
    const segment = document.querySelector('section[data-chapter-id="${number}"]')
    const track = document.querySelector('[data-paged-part="track"]')
    // 首屏静态文章尚无 data-reader-part，限定在章节标题旁，避免取到相邻章。
    const initial = !segment && !track && !document.querySelector('section[data-chapter-id]')
      ? document.querySelector('section > div > header > h2[data-zh-skip]')?.closest('section') : null
    const root = segment || track || initial
    const article = initial ? initial.querySelector('header + article') : root?.querySelector('article[data-reader-part="text"]')
    if (!article) return '{}'
    const copy = article.cloneNode(true)
    const originals = article.querySelectorAll('*')
    copy.querySelectorAll('*').forEach((node, index) => {
      const style = typeof getComputedStyle === 'function' ? getComputedStyle(originals[index]) : node.style
      if (node.hidden || node.getAttribute('aria-hidden') === 'true' || style.display === 'none' || style.visibility === 'hidden')
        node.remove()
    })
    const button = root.querySelector('button[aria-label^="评论"]')
    return JSON.stringify({
      html: copy.innerHTML,
      title: root.querySelector('h2,h3')?.textContent,
      count: button?.getAttribute('aria-label')?.match(/\\d+/)?.[0]
    })
  })()`
  const raw = await ctx.browser.load({ url, script })
  let result
  try {
    result = JSON.parse(raw)
    if (typeof result === 'string')
      result = JSON.parse(result)
  }
  catch {
    throw new SourceError('parse', { sourceId: 'alicesw', operation: 'getContent', field: 'content.webview' })
  }
  if (typeof result?.html !== 'string' || !result.html.trim()) {
    ctx.notify('未获取到正文，请刷新重试，或检查当前线路和登录状态')
    ctx.require(false, typeof result?.html === 'string'
      ? 'content.text'
      : 'content.article')
  }
  const article = ctx.parsePage(result.html.replace(/[\u200B\u200C\u2063\uFEFF]/gu, ''))
  const content = readContent(ctx, article, article, {
    baseUrl: url,
    imageLayout: 'block',
    image: {
      attributes: ['src', 'data-media-fallback', 'data-src'],
    },
  })
  if (!result.count)
    return content
  const input = JSON.stringify({ number, title: result.title })
  const button = chapterComments({
    count: Number(result.count),
    action: action('chapter', input),
    width: await ctx.screenWidth(),
  })
  return button
    ? `${content}\r\n${button}`
    : content
}
