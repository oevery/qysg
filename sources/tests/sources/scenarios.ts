import type { Scenario, TransportOptions } from '@oevery/qysg-source-kit/testing'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { identifyRequest } from '@oevery/qysg-source-kit/testing'

export function fixture(id: string, name: string) {
  return readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', id === 'po18x'
    ? 'po18x/legacy'
    : id, `${name}.html`), 'utf8')
}

export function exchange(method: string, url: string, data: string, opts?: TransportOptions, statusCode = 200) {
  return {
    request: identifyRequest(method, url, opts),
    response: {
      method,
      data,
      statusCode,
      headers: {},
      body: '',
      statusMessage: '',
    },
    charset: null,
    capturedAt: null,
  }
}

// 历史 HTML + 人工给定请求预期及合成 200；不冒充完整网络采集。
export function legacyScenario<K extends Scenario['operation']>(id: string, operation: K): Scenario & { operation: K } {
  const origin = 'https://wap.po18x.vip'
  const paths = {
    info: '/book/123027/',
    chapter: '/123/123027/',
    content: '/123/123027/24648456.html',
    find: '/sort/1_1/',
  }
  let args: unknown[]
  let requests
  if (operation === 'search') {
    args = ['我的', 1]
    requests = [
      exchange('post', `${origin}/s.php`, fixture(id, operation), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 's=%CE%D2%B5%C4&type=articlename',
      }),
    ]
  }
  else {
    const url = origin + paths[operation as keyof typeof paths]
    args = operation === 'find'
      ? [url, 1]
      : [url]
    requests = [
      exchange('get', url, fixture(id, operation)),
    ]
    if (operation === 'chapter')
      requests.push(exchange('get', `${origin}/123/123027_2/`, '<ul class="chapters"></ul><div class="page"></div>'))
  }
  return {
    version: 1,
    sourceId: id,
    operation,
    args,
    provenance: 'synthetic',
    exchanges: requests,
  }
}
