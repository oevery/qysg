import type { HttpParameters, ImageReference, SourceContext } from '@oevery/qysg-source-kit'
import { SourceError } from '@oevery/qysg-source-kit'

export type Context = Pick<SourceContext, 'http' | 'parseJson' | 'require' | 'parallel' | 'parsePage'>
export const origin = 'https://www.pixiv.net'
const headers = { Referer: `${origin}/` }

export function image(url?: string): ImageReference | '' {
  return url && /^https:\/\/i\.pximg\.net\/[\w./-]+$/.test(url)
    ? { url, headers }
    : ''
}

export async function api<T>(ctx: Context, path: string, query: HttpParameters = {}) {
  const response = await ctx.http(`${origin}/ajax/${path}`, {
    headers: { ...headers, Accept: 'application/json' },
    query: Array.isArray(query)
      ? [
          ...query,
          ['lang', 'zh'],
        ]
      : { ...query, lang: 'zh' },
  })
  const result = ctx.parseJson(response, 'pixiv.json') as { error: boolean, body: T }
  ctx.require(result?.error === false && result.body != null, 'pixiv.body', 'response', response)
  return result.body
}

// 可选数据允许降级。超时、取消、预算等运行时错误仍由调用方处理。
export function siteFailure(error: unknown) {
  if (error instanceof SourceError && [
    'http',
    'response',
    'transport',
    'parse',
    'encoding',
  ].includes(error.code)) {
    return error
  }
  throw error
}

// 只检查当前请求能否读取账号设置，不保存 Cookie 或个人资料。
export async function isLoggedIn(ctx: Context) {
  const response = await ctx.http(`${origin}/ajax/settings/self?lang=zh`, {
    headers: { ...headers, Accept: 'application/json' },
    throwOnHttpError: false,
    followRedirects: false,
  })
  if (response.statusCode !== 200)
    return false
  const result = ctx.parseJson(response) as { error: boolean, body: unknown }
  return result?.error === false && result.body !== null && typeof result.body === 'object'
    && !Array.isArray(result.body) && Object.keys(result.body).length > 0
}
