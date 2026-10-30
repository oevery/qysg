import type { Operation, Scenario } from '#src/node/run'
import type { HttpOptions } from '#src/types/index'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { identifyRequest } from '#src/node/run'

export function fixture(id: string, name: string) {
  return readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', id, `${name}.html`), 'utf8')
}

export function exchange(method: string, url: string, data: string, opts?: HttpOptions, statusCode = 200) {
  return { request: identifyRequest(method, url, opts), response: { method, data, statusCode, headers: {}, body: '', statusMessage: '' }, charset: null, capturedAt: null }
}

// 历史 HTML + 人工给定请求预期及合成 200；不冒充完整网络采集。
export function legacyScenario(id: string, operation: Operation): Scenario {
  const origin = { 'alicesw': 'https://www.alicesw.com', '69xku': 'https://www.69xku.com', 'po18x': 'https://wap.po18x.vip' }[id]!
  const paths = {
    'alicesw': { info: '/novel/49989.html', chapter: '/other/chapters/id/49989.html', content: '/book/51226/7c7c49563a3ec.html', find: '/other/rank_hits/order/hits_day.html' },
    '69xku': { info: '/book/3571/', chapter: '/book/3571/', content: '/book/3571/599078.html', find: '/sort/1/1/' },
    'po18x': { info: '/book/123027/', chapter: '/123/123027/', content: '/123/123027/24648456.html', find: '/sort/1_1/' },
  }[id]!
  let args: unknown[]
  let requests
  if (operation === 'search') {
    args = ['我的', 1]
    requests = [id === 'alicesw'
      ? exchange('get', `${origin}/search.html?q=%E6%88%91%E7%9A%84&f=_all&p=1`, fixture(id, operation))
      : exchange('post', origin + (id === '69xku' ? '/search/' : '/s.php'), fixture(id, operation), { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: id === '69xku' ? 'searchkey=%E6%88%91%E7%9A%84&action=login&submit=' : 's=%CE%D2%B5%C4&type=articlename' })]
  }
  else {
    const url = origin + paths[operation as keyof typeof paths]
    args = operation === 'find' ? [url, 1] : [url]
    requests = [exchange('get', url, fixture(id, operation))]
    if (id === 'po18x' && operation === 'chapter')
      requests.push(exchange('get', `${origin}/123/123027_2/`, '<ul class="chapters"></ul><div class="page"></div>'))
  }
  return { version: 1, sourceId: id, operation, args, provenance: 'synthetic', exchanges: requests }
}
