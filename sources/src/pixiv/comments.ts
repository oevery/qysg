import type { SourceContext } from '@oevery/qysg-source-kit'
import type { Work } from './books.ts'
import { action, chapterComments, defineStore } from '@oevery/qysg-source-kit'
import { api, siteFailure } from './api.ts'

type CommentInfo = Pick<Work, 'id' | 'userId' | 'illustType' | 'commentOff' | 'commentCount'>

interface CommentTarget {
  kind: 'novel' | 'illust'
  id: string
  author?: string
}

export function isCommentTarget(input: unknown): input is CommentTarget {
  const value = input as Partial<CommentTarget> | null
  return (value?.kind === 'novel' || value?.kind === 'illust')
    && typeof value.id === 'string' && /^[1-9]\d*$/.test(value.id)
    && (value.author == null || typeof value.author === 'string')
}

function commentAction(kind: CommentTarget['kind'], work: CommentInfo) {
  if (work.commentOff !== 0)
    return
  const target: CommentTarget = { kind, id: work.id, author: work.userId }
  return {
    action: action('comments', JSON.stringify(target)),
    count: work.commentCount,
  }
}

// 给可选数据单独留出短等待窗口。超出窗口后只用正文，运行时终止仍向上传播。
async function optional<T>(request: Promise<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout>
  const limit = new Promise<undefined>((resolve) => {
    timer = setTimeout(resolve, ms, undefined)
  })
  try {
    return await Promise.race([request, limit])
  }
  catch (error) {
    siteFailure(error)
    return undefined
  }
  finally {
    clearTimeout(timer!)
  }
}

const useArtwork = defineStore('artwork', {
  state: () => ({ last: undefined as CommentInfo | undefined }),
})

async function rememberArtwork(ctx: SourceContext, work: CommentInfo) {
  const cache = await useArtwork(ctx)
  const { id, userId, illustType, commentOff, commentCount } = work
  await cache.$patch({
    last: {
      id,
      userId,
      illustType,
      commentOff,
      commentCount,
    },
  })
}

export async function introComments(ctx: SourceContext, kind: CommentTarget['kind'], work: Work) {
  if (kind === 'illust')
    await rememberArtwork(ctx, work)
  return commentAction(kind, work)
}

export async function mangaFooter(ctx: SourceContext, id: string) {
  let work = (await useArtwork(ctx)).last
  if (work?.id !== id) {
    work = await optional(api<CommentInfo>(ctx, `illust/${id}`), 1500)
    if (work?.id !== id || (work.illustType !== 0 && work.illustType !== 1))
      return ''
    await rememberArtwork(ctx, work)
  }
  return work.illustType === 1
    ? commentFooter(ctx, 'illust', work)
    : ''
}

export async function commentFooter(ctx: SourceContext, kind: CommentTarget['kind'], work: CommentInfo) {
  const button = commentAction(kind, work)
  if (!button)
    return ''
  const width = await optional(ctx.screenWidth(), 250)
  return chapterComments({ ...button, width, showWithoutCount: true })
}
