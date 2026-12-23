// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { installApp } from '../../../source-kit/src/app/install'
import alicesw from '../../src/alicesw'

afterEach(() => vi.unstubAllGlobals())

it('原生发现离线生成，重装后读取当前线路和已保存的自定义地址', async () => {
  const stored = new Map<string, string>()
  const callHandler = vi.fn(async (name: string, key: string) => {
    if (name === 'cache.get')
      return stored.get(key) ?? null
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
  expect(JSON.parse(cold).map((item: { title: string }) => item.title)).toContain('作品榜')
  expect(await install().getfinds()).toBe(cold)
  stored.set('访问线路', '自定义')
  stored.set('自定义地址', 'https://alice.example/')
  const active = install()
  expect(JSON.parse(await active.getfinds())[1].default).toBe('自定义')
  expect(await active.getloginurl()).toBe('https://alice.example/login?redirect=%2F')
  expect(callHandler.mock.calls.some(([name]) => name === 'http')).toBe(false)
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
