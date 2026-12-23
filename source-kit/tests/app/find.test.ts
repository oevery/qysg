// @vitest-environment node
import type { Find } from '../../src/index'
import { runInNewContext } from 'node:vm'
import { afterEach, expect, it, vi } from 'vitest'
import { installApp } from '../../src/app/install'
import { defineSource, find } from '../../src/index'
import { action } from '../../src/index.ts'

afterEach(() => vi.unstubAllGlobals())

const route = find.select({
  title: '线路',
  options: ['推荐', '自定义'],
  default: '推荐',
  action: action('changed', 'route'),
})
const address = find.input({ title: '地址', width: 'half', default: '示例' })
const settings = find.settings({ route, address })

it('建组后替换字段或修改选项不影响原有缓存键与选项', () => {
  const options = ['推荐', '官方']
  const fields = {
    route: find.select({ title: '线路', options, default: '推荐' }),
    address: find.input({ title: '地址' }),
  }
  const group = find.settings(fields)
  fields.address = find.input({ title: '其他' })
  fields.route.title = '新线路'
  options.pop()
  expect(group.fields.address.title).toBe('地址')
  expect(group.fields.route.title).toBe('线路')
  expect(group.fields.route.options).toEqual(['推荐', '官方'])
})

it('混合发现入口按原生协议输出，设置动作读取最新值，恢复只删除本组键', async () => {
  const cache = new Map([
    ['线路', '已下线'],
    ['地址', ''],
    ['其他', '保留'],
  ])
  const callHandler = vi.fn(async (name: string, key: string) => {
    if (name === 'cache.get')
      return cache.get(key) ?? null
    if (name === 'cache.remove')
      cache.delete(key)
  })
  const target: Record<string, any> = {
    flutter_inappwebview: { callHandler },
  }
  vi.stubGlobal('window', target)
  installApp(defineSource({
    id: 'find',
    name: '发现',
    url: 'https://example.org',
    operations: {
      async getDiscoveryEntries(ctx) {
        return [
          ...find.group('分类', [
            find.list('全部', '/all?page={{page}}'),
          ]),
          ...find.group('设置', [
            ...await settings.entries(ctx),
            find.button('恢复', action('reset')),
            find.webview('发布页', '/site', { intercept: true, width: 'half' }),
          ]),
          find.title('榜单'),
          find.list('新书', '/new', 'full'),
          find.script('说明', 'help()', 'default'),
        ]
      },
      shouldAllowNavigation: () => true,
      async getHelp(ctx) {
        return JSON.stringify(await settings.read(ctx))
      },
    },
    actions: {
      async changed(ctx, key) {
        const values = await settings.read(ctx)
        ctx.notify(`${key}=${values.route}`)
        await ctx.refreshExplore()
      },
      async reset(ctx) {
        await settings.reset(ctx)
        await ctx.refreshExplore()
      },
    },
  }))
  const menu = JSON.parse(await target.getfinds())
  expect(menu).toEqual([
    { title: '分类', url: '' },
    { title: '全部', type: 0, url: '/all?page={{page}}' },
    { title: '设置', url: '' },
    {
      title: '线路',
      type: 2,
      width: 0,
      chars: ['推荐', '自定义'],
      default: '推荐',
      action: action('changed', 'route'),
    },
    {
      title: '地址',
      type: 3,
      width: 1,
      default: '示例',
    },
    {
      title: '恢复',
      type: 4,
      width: 0,
      action: action('reset'),
    },
    {
      title: '发布页',
      url: '/site',
      type: 1,
      width: 1,
      useShouldOverrideUrlLoading: true,
    },
    { title: '榜单', url: '' },
    {
      title: '新书',
      url: '/new',
      type: 0,
      width: 3,
    },
    {
      title: '说明',
      js: 'help()',
      type: 0,
      width: 0,
    },
  ])
  cache.set('线路', '自定义')
  cache.set('地址', '新地址')
  await runInNewContext(menu[3].action, target)
  expect(callHandler).toHaveBeenCalledWith('showToast', 'route=自定义')
  expect(callHandler).toHaveBeenLastCalledWith('refreshExplore')
  expect(JSON.parse(await target.gethelp())).toEqual({ route: '自定义', address: '新地址' })
  expect(JSON.parse(await target.getfinds()).slice(3, 5).map((item: { default: string }) => item.default)).toEqual(['自定义', '新地址'])
  await runInNewContext(menu[5].action, target)
  expect(callHandler).toHaveBeenLastCalledWith('refreshExplore')
  expect(cache).toEqual(new Map([
    ['其他', '保留'],
  ]))
  expect(JSON.parse(await target.gethelp())).toEqual({ route: '推荐', address: '示例' })
})

it('设置键冲突和无效默认值在读取前报错', () => {
  expect(() => find.settings({
    route,
    other: find.input({ title: '线路' }),
  })).toThrow('find.title')
  expect(() => find.settings({
    login: find.input({ title: 'LoginInfo' }),
  })).toThrow('find.title')
  expect(() => find.settings({
    route: { ...route, default: '失效' },
  })).toThrow('find.options')
})

it('直接构造的非法宽度和跨组重复标题被拒绝，缓存读取失败保留桥接诊断', async () => {
  const callHandler = vi.fn(async (name: string) => {
    if (name === 'cache.get')
      throw new Error('读取失败')
  })
  const target: Record<string, any> = {
    flutter_inappwebview: { callHandler },
  }
  vi.stubGlobal('window', target)
  let entries: Find[] = [
    { ...address, width: 3 } as unknown as Find,
  ]
  installApp(defineSource({
    id: 'invalid',
    name: '发现',
    url: 'https://example.org',
    operations: {
      async getDiscoveryEntries(ctx) {
        return entries.length
          ? entries
          : settings.entries(ctx)
      },
    },
  }))
  expect(await target.getfinds()).toBe('[]')
  entries = [
    route,
    find.title('另一组'),
    route,
  ]
  expect(await target.getfinds()).toBe('[]')
  entries = []
  expect(await target.getfinds()).toBe('[]')
  expect(callHandler).toHaveBeenCalledWith('log', expect.stringContaining('"code":"transport"'))
})
