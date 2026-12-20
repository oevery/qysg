// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { installApp } from '../../../source-kit/src/app/install'
import alicesw from '../../src/alicesw'

afterEach(() => vi.unstubAllGlobals())

it('重新安装书源后复用原生发现缓存，存储失败时仍返回在线导航', async () => {
  const stored = new Map<string, string>()
  let unavailable = false
  const callHandler = vi.fn(async (name: string, key: string, value: string) => {
    if (name === 'http') {
      const items = value.includes('/categories')
        ? [
            { name: '科幻', id: 25 },
          ]
        : [
            { title: '字数榜', periods: [], id: 22 },
          ]
      return {
        data: JSON.stringify({
          data: items.map(item => ({ ...item, sort_order: 1, is_active: true })),
        }),
        statusCode: 200,
        headers: {},
        method: 'get',
        body: '',
        statusMessage: '',
      }
    }
    if (unavailable && name.startsWith('cache.'))
      throw new Error('storage unavailable')
    if (name === 'cache.get')
      return stored.get(key) ?? null
    if (name === 'cache.set')
      stored.set(key, value)
    return null
  })
  const install = () => {
    const target: Record<string, any> = {
      flutter_inappwebview: { callHandler },
    }
    vi.stubGlobal('window', target)
    installApp(alicesw)
    return target
  }
  const cold = await install().getfinds()
  expect(JSON.parse(cold).map((item: { title: string }) => item.title)).toContain('科幻')
  expect(await install().getfinds()).toBe(cold)
  expect(callHandler.mock.calls.filter(([name]) => name === 'http')).toHaveLength(2)
  unavailable = true
  expect(await install().getfinds()).toBe(cold)
  expect(callHandler.mock.calls.filter(([name]) => name === 'http')).toHaveLength(4)
})

it('爱丽丝实际装配不降级登录 HTTP 失败，也不写入成功缓存', async () => {
  const callHandler = vi.fn(async (name: string, ..._args: unknown[]) => {
    if (name === 'http') {
      return {
        data: '个人中心',
        statusCode: 503,
        headers: {},
        method: 'get',
        body: '',
        statusMessage: '',
      }
    }
    return null
  })
  const target: Record<string, any> = {
    flutter_inappwebview: { callHandler },
  }
  vi.stubGlobal('window', target)
  installApp(alicesw)
  expect(await target.login()).toBe(false)
  expect(callHandler.mock.calls.some(([name]) => name === 'cache.set')).toBe(false)
  const log = callHandler.mock.calls.find(([name]) => name === 'log')!
  expect(JSON.parse(log[1] as string)).toMatchObject({
    code: 'http',
    statusCode: 503,
    operation: 'login',
    requestId: 1,
  })
})
