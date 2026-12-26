import type { SourceContext } from '@oevery/qysg-source-kit'
import { createRoutes } from '../shared/routes.ts'

export const baseUrl = 'https://aabook.xyz'
export const { originFor, routeEntries, routeActions } = createRoutes({
  '01 默认线路': baseUrl,
  '02 备用线路': 'https://fqbook.cc',
  '03 备用线路': 'https://aabook.net',
  '04 备用线路': 'https://aavbook.cc',
  '05 备用线路': 'https://aabook.cyou',
}, 'https://myaavideonet.neocities.org/aabook.html', '仅填写可信书库的 HTTPS 根地址。', '请重新打开找书或作品榜')

// 旧书架和页面回传的标识始终属于默认站点，切线只发生在请求边界。
export function routeUrl(ctx: Pick<SourceContext, 'require'>, origin: string, input: string) {
  const url = new URL(input, baseUrl)
  ctx.require(url.protocol === 'https:', 'request.protocol', 'unsupported')
  ctx.require(url.origin === baseUrl, 'fqsk.address')
  return origin + url.pathname + url.search
}
