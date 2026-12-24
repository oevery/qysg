import type { SourceContext, WebViewSession } from '@oevery/qysg-source-kit'
import { action, chapterComments, readContent, readTextContent } from '@oevery/qysg-source-kit'
import { apiDefaults, data } from './books.ts'
import { decodeChapterContent, readerTicket } from './ticket.ts'

export function siteSession(origin: string, retryUnauthorizedAsGuest = false): WebViewSession {
  return {
    origin,
    page: '/',
    tokenKey: 'access_token',
    transport: 'native',
    retryUnauthorizedAsGuest,
  }
}

interface Reading {
  can_read: boolean
  chapter?: { chapter_no: number, display_title?: string, title?: string, comment_count?: number }
  content?: string
  content_encoded?: string
  content_nonce?: string
}

function needsTicket(text: string) {
  try {
    return JSON.parse(text)?.code === 'READER_TICKET_REQUIRED'
  }
  catch {
    return false
  }
}

async function requestChapter(ctx: SourceContext, origin: string, number: string) {
  const api = ctx.http.create({
    ...apiDefaults(origin),
    session: siteSession(origin, true),
  })
  async function read() {
    const ticket = await readerTicket(ctx, origin)
    const response = await api(`/chapters/${number}`, {
      headers: { 'X-Reader-Token': ticket.token, 'X-Reader-Shield': '1' },
      throwOnHttpError: false,
    })
    const rejected = response.statusCode === 403 && needsTicket(response.text)
    if (rejected)
      await ticket.reject()
    return { response, token: ticket.token, rejected }
  }
  const first = await read()
  const { response, token } = first.rejected
    ? await read()
    : first
  ctx.require(response.statusCode === 200, 'chapter.read', 'http', response)
  const result = data<Reading>(ctx, response, 'chapter.read')
  ctx.require(typeof result.can_read === 'boolean', 'chapter.can_read', 'parse', response)
  if (result.can_read === false) {
    ctx.notify('当前章节不可读，请检查登录状态和阅读权限')
    ctx.require(false, 'content.access')
  }
  const chapter = result.chapter
  if (chapter)
    ctx.require(String(chapter.chapter_no) === number, 'chapter.number')
  let text = result.content
  if (!text && result.content_encoded && result.content_nonce) {
    try {
      text = decodeChapterContent(result.content_encoded, result.content_nonce, token)
    }
    catch {
      ctx.require(false, 'content.decode', 'parse', response)
    }
  }
  ctx.require(typeof text === 'string' && text.trim(), 'content.text')
  return { text: text!, chapter }
}

export async function readChapter(ctx: SourceContext, origin: string, number: string) {
  const { text, chapter } = await requestChapter(ctx, origin, number)
  const clean = text.replace(/[\u200B\u200C\u2063\uFEFF]/gu, '').trim()
  let content: string
  if (/<(?:p|div|br|img)\b/i.test(clean)) {
    const article = ctx.parsePage(clean)
    content = readContent(ctx, article, article, {
      baseUrl: origin,
      imageLayout: 'block',
      image: {
        resolve(element, src) {
          const path = element.getAttribute('src')
          return path?.startsWith('/api/v1/media/')
            ? `https://img.321cdn.com${path}`
            : src
        },
      },
    })
  }
  else {
    content = readTextContent(ctx, clean, { lineBreaks: 'paragraph' })
  }
  const width = await ctx.screenWidth()
  const input = JSON.stringify({ number, title: chapter?.display_title || chapter?.title })
  const button = chapterComments({
    count: chapter?.comment_count,
    showWithoutCount: true,
    action: action('chapter', input),
    width,
  })
  return button
    ? `${content}\r\n${button}`
    : content
}
