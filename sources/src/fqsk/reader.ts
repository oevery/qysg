import type { SourceContext } from '@oevery/qysg-source-kit'
import { chapterTag, extractChapters, extractContent, readContent, requireContent } from '@oevery/qysg-source-kit'
import { baseUrl, routeUrl } from './routes.ts'

export async function chapters(ctx: SourceContext, origin: string, tocUrl: string) {
  const document = await ctx.fetchPage(routeUrl(ctx, origin, tocUrl), { debugType: 'chapter' })
  return extractChapters(ctx, document, {
    baseUrl,
    container: '.section_list',
    items: '.section_list a[href^="read-"]',
    validation: 'named-items',
    map(link) {
      const title = link.attr('title')
      const words = title.match(/字数[：:]\s*(\d+)/)?.[1]
      const publishedAt = title.match(/更新时间[：:]\s*(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/)?.[1]
      return {
        name: link.text(),
        chapterId: link.url(baseUrl),
        tag: chapterTag({
          wordCount: words
            ? Number(words)
            : undefined,
          publishedAt,
        }),
      }
    },
  })
}

export async function readChapter(ctx: SourceContext, origin: string, input: string) {
  const url = routeUrl(ctx, origin, input)
  const entry = await ctx.requestPage(url, { debugType: 'content' })
  const { text } = entry.response

  // 正文页通过 _getcontent.php 动态返回内容，需先从 read 页提取 token
  const chapterId = text.match(/ajaxGetContent\("?(\d+)"?\)/)?.[1] || url.match(/read-(\d+)\.html/i)?.[1] || ''
  const token = text.match(/_getcontent\.php\?id="\+chapid\+"&v=([\w-]+)/)?.[1]

  if (chapterId && token) {
    const contentNode = await ctx.fetchPage(`${origin}/_getcontent.php`, {
      query: { id: chapterId, v: token },
      headers: { Referer: url },
    })
    // 这个动态片段只用一次，提取和去前缀后的提示校验共用清理后的节点。
    for (const hidden of contentNode.findAll('[aria-hidden="true"]'))
      hidden.raw?.remove()
    const parsed = extractContent(contentNode, {
      filter: { adText: true },
      baseUrl: url,
      imageLayout: 'block',
    }).replace(/^aabook_readfile\s*/i, '').trim()
    if (parsed)
      return requireContent(ctx, contentNode, parsed)
  }

  return readContent(ctx, entry.page, '#chapter_content', {
    filter: { adText: true },
    baseUrl: url,
    imageLayout: 'block',
  })
}
