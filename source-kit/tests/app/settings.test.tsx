import type { HTMLButtonElement, HTMLInputElement } from 'happy-dom'
import type { OpenSettingsOptions } from '../../src/index.ts'
// @vitest-environment node
import { Buffer } from 'node:buffer'
import { runInNewContext } from 'node:vm'
import { Window } from 'happy-dom'
import { render, options as rendering } from 'preact'
import { afterEach, expect, it, vi } from 'vitest'
import { pageRenderer } from '../../src/app/document.ts'
import { installApp } from '../../src/app/install'
import { startPage } from '../../src/app/page'
import { defineSource, find } from '../../src/index'
import { action, openSettings } from '../../src/index.ts'
import { SettingsPage, SourceProvider } from '../../src/ui'

afterEach(() => {
  rendering.debounceRendering = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const settings = find.settings({
  route: find.select({
    title: '线路',
    options: ['推荐', '自定义', '备用'],
    default: '推荐',
  }),
  address: find.input({ title: '地址' }),
  count: find.input({ title: '数量', default: '10' }),
  tips: find.select({
    title: '提示',
    options: ['关', '开'],
    default: '开',
  }),
})

function setup(options: Partial<Omit<OpenSettingsOptions<typeof settings.fields>, 'page'>> = {}) {
  const cache = new Map([
    ['其他', '保留'],
  ])
  const dom = new Window()
  const { document } = dom
  vi.stubGlobal('document', document)
  rendering.debounceRendering = callback => callback()
  const edit = vi.fn((): string | Promise<string> => document.body.innerHTML)
  const callHandler = vi.fn(async (name: string, key: string, value: string) => {
    if (name === 'cache.get')
      return cache.get(key) ?? ''
    if (name === 'cache.set')
      cache.set(key, value)
    if (name === 'cache.remove')
      cache.delete(key)
    if (name === 'base64encode')
      return Buffer.from(key).toString('base64')
    if (name === 'startBrowser') {
      const html = Buffer.from(key.split(',')[1], 'base64').toString()
      document.body.innerHTML = html.split('<body>')[1].split('<script')[0]
      await startPage(({ root, ...ctx }) => {
        render(<SourceProvider value={ctx}><SettingsPage /></SourceProvider>, root)
      }, { id: 'settings', name: '设置', url: 'https://example.org' }, 'test')
      return edit()
    }
  })
  const target: Record<string, any> = Object.assign(dom, {
    flutter_inappwebview: { callHandler },
  })
  vi.stubGlobal('window', target)
  installApp(defineSource({
    id: 'settings',
    pages: { settings: './settings.tsx' },
    name: '设置',
    url: 'https://example.org',
    operations: {
      getDiscoveryEntries: ctx => settings.entries(ctx),
    },
    actions: {
      async reset(ctx) {
        await settings.reset(ctx)
      },
      async open(ctx) {
        await openSettings(ctx, settings, {
          title: '设置',
          page: 'settings',
          controls: {
            address: {
              type: 'url',
              when: { key: 'route', value: '自定义' },
              required: true,
            },
            tips: { type: 'switch' },
            count: { type: 'number' },
          },
          validate: values => Number(values.count) > 20
            ? '最多 20'
            : undefined,
          ...options,
        })
      },
    },
  }), true, {
    renderPage: pageRenderer('', ''),
  })
  const open = () => runInNewContext(action('open'), target)
  const change = (name: string, value: string) => {
    const el = document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!
    el.value = value
    el.dispatchEvent(new dom.Event('input', { bubbles: true }))
  }
  return {
    open,
    change,
    target,
    cache,
    edit,
    callHandler,
    document,
  }
}

it('设置页原生回传超时只提示重新打开，草稿不落盘', async () => {
  vi.useFakeTimers()
  const { open, change, cache, edit, callHandler, target } = setup()
  const native = Promise.withResolvers<string>()
  edit.mockImplementationOnce(() => native.promise)
  const pending = open()
  await vi.advanceTimersByTimeAsync(60000)
  change('count', '18')
  native.reject(new Error('native'))
  await vi.advanceTimersByTimeAsync(5000)
  expect(callHandler.mock.calls.filter(([name]) => name === 'showToast')).toEqual([
    ['showToast', '设置已超时，修改未保存，请关闭后稍等几秒重新打开'],
  ])
  await pending
  expect(callHandler).not.toHaveBeenCalledWith('back')
  expect(callHandler).not.toHaveBeenCalledWith('refreshExplore')
  expect(cache.has('数量')).toBe(false)
  callHandler.mockClear()
  await vi.advanceTimersByTimeAsync(5000)
  expect(callHandler.mock.calls.some(([name]) => name === 'cache.get')).toBe(false)
  target.dispatchEvent(new target.Event('pagehide'))
})

it('原生读写与网页共用标题键，条件字段校验、开关、取消和恢复使用本次草稿', async () => {
  const { open, change, target, cache, edit, callHandler, document } = setup()
  const address = 'https://demo.example/中文?a=1&b=2'
  edit.mockImplementationOnce(() => {
    document.querySelector<HTMLButtonElement>('[name=route]')!.click()
    document.querySelector<HTMLButtonElement>('dialog[open] [value=自定义]')!.click()
    change('address', address)
    document.querySelector<HTMLInputElement>('[role=switch]')!.click()
    return document.body.innerHTML
  })
  await open()
  expect(cache.get('线路')).toBe('自定义')
  expect(cache.get('地址')).toBe(address)
  expect(cache.get('提示')).toBe('关')
  expect(JSON.parse(await target.getfinds())[0].default).toBe('自定义')
  expect(callHandler).toHaveBeenCalledWith('refreshExplore')
  edit.mockImplementationOnce(() => {
    change('address', 'bad')
    return document.body.innerHTML
  })
  await open()
  expect(document.querySelector('[name=address]')?.closest('fieldset')?.textContent).toContain('网址')
  expect(cache.get('地址')).toBe(address)
  cache.set('线路', '推荐')
  edit.mockReturnValueOnce('')
  await open()
  expect(document.querySelector('img')).toBeNull()
  expect(document.querySelector('[name=address]')?.closest('fieldset')?.hasAttribute('hidden')).toBe(true)
  expect(document.querySelector<HTMLInputElement>('[name=address]')?.value).toBe(address)
  edit.mockImplementationOnce(() => {
    document.querySelector<HTMLButtonElement>('[data-action=reset]')!.click()
    return document.body.innerHTML
  })
  await open()
  expect(cache).toEqual(new Map([
    ['其他', '保留'],
  ]))
})

it('不完整的面板和非二选一开关在打开页面前拒绝', async () => {
  const { open, edit } = setup({
    panels: [
      {
        id: 'incomplete',
        label: '路线',
        fields: ['route'],
      },
    ],
  })
  await open()
  expect(edit).not.toHaveBeenCalled()
  const invalid = setup({
    controls: {
      route: { type: 'switch' },
    },
  })
  await invalid.open()
  expect(invalid.edit).not.toHaveBeenCalled()
  expect(invalid.callHandler).not.toHaveBeenCalledWith('base64encode', expect.anything())
})

it('另一面板中的必填项显示字段名和原因，修正后可正常保存', async () => {
  const { open, edit, document, change, cache } = setup({
    controls: {
      address: { required: true },
    },
    panels: [
      {
        id: 'main',
        label: '常规',
        fields: ['route', 'count', 'tips'],
      },
      {
        id: 'network',
        label: '网络',
        fields: ['address'],
      },
    ],
  })
  edit.mockImplementationOnce(() => {
    expect(document.querySelector('[data-tab="network"]')?.hasAttribute('hidden')).toBe(true)
    const status = document.querySelector('[role=status]')!
    expect(status.textContent).toContain('请检查「地址」：请填写此项')
    expect(document.querySelector('nav')!.querySelectorAll('button')[1].hasAttribute('data-invalid')).toBe(true)
    status.querySelector('button')!.click()
    change('address', 'https://example.org')
    expect(status.textContent).toContain('保存')
    return document.body.innerHTML
  })
  await open()
  expect(cache.get('地址')).toBe('https://example.org')
})

it('连续条件使用同一份草稿，隐藏字段按打开时的值保存', async () => {
  const { open, edit, cache, change, document } = setup({
    controls: {
      address: {
        when: { key: 'route', value: '自定义' },
      },
      count: {
        when: { key: 'address', value: '显示' },
      },
    },
  })
  cache.set('线路', '自定义')
  cache.set('地址', '显示')
  cache.set('数量', '12')
  edit.mockImplementation(() => {
    change('count', '15')
    change('address', '隐藏')
    document.querySelector<HTMLButtonElement>('[name=route]')!.click()
    document.querySelector<HTMLButtonElement>('dialog[open] [value=推荐]')!.click()
    return document.body.innerHTML
  })
  await open()
  expect(cache.get('线路')).toBe('推荐')
  expect(cache.get('地址')).toBe('显示')
  expect(cache.get('数量')).toBe('12')
})

it('草稿等于默认值仍可恢复，恢复后继续编辑沿用默认的隐藏值', async () => {
  const { open, edit, cache, change, document } = setup()
  cache.set('线路', '自定义')
  cache.set('地址', 'https://old.example')
  const reset = () => document.querySelector<HTMLButtonElement>('[data-action=reset]')!
  edit.mockImplementation(() => {
    change('address', '')
    document.querySelector<HTMLButtonElement>('[name=route]')!.click()
    document.querySelector<HTMLButtonElement>('dialog[open] [value=推荐]')!.click()
    reset().click()
    change('count', '1.5')
    return document.body.innerHTML
  })
  await open()
  expect(reset().type).toBe('button')
  expect(reset().disabled).toBe(false)
  expect(cache.get('地址')).toBe('')
  expect(cache.get('数量')).toBe('1.5')
})

it('hTTPS 根地址在网页和回传时都校验，成功文案异常使用默认提示', async () => {
  const { open, edit, cache, change, document, callHandler } = setup({
    controls: {
      address: { type: 'url', format: 'https-origin', required: true },
    },
    savedMessage() {
      throw new Error('message')
    },
  })
  const good = 'https://test.example/'
  for (const value of [
    'http://test.example',
    'https://test.example/path',
    'https://user@test.example',
    'https://test.example?x',
  ]) {
    edit.mockImplementationOnce(() => {
      change('address', value)
      return document.body.innerHTML
    })
    await open()
    expect(document.querySelector('[name=address]')!.closest('fieldset')!.textContent).toContain('HTTPS 根地址')
  }
  edit.mockImplementationOnce(() => {
    change('address', good)
    return document.body.innerHTML.replace(encodeURIComponent(good), encodeURIComponent('http://test.example'))
  })
  await open()
  expect(cache.has('地址')).toBe(false)
  expect(callHandler).not.toHaveBeenCalledWith('refreshExplore')
  edit.mockImplementationOnce(() => {
    change('address', good)
    return document.body.innerHTML
  })
  await open()
  expect(cache.get('地址')).toBe(good)
  expect(callHandler).toHaveBeenCalledWith('refreshExplore')
  expect(callHandler).toHaveBeenCalledWith('showToast', '设置已保存，当前列表可手动刷新')
})

it('前台浏览器关闭返回字符串 null 时静默取消', async () => {
  const { open, edit, callHandler } = setup()
  edit.mockReturnValueOnce('null')
  await open()
  expect(edit).toHaveBeenCalledOnce()
  expect(callHandler.mock.calls.map(([name]) => name)).not.toContain('showToast')
  expect(callHandler.mock.calls.map(([name]) => name)).not.toContain('refreshExplore')
  expect(callHandler.mock.calls.map(([name]) => name)).not.toContain('cache.set')
})

it('拒绝旧页面、篡改选项和业务错误，防止覆盖编辑期间变更的原生设置', async () => {
  const { open, cache, callHandler, edit, change, document } = setup()
  edit.mockReturnValueOnce('')
  await open()
  const previous = document.body.innerHTML
  edit.mockReturnValueOnce(previous)
  await open()
  edit.mockImplementationOnce(() => document.body.innerHTML.replace(encodeURIComponent('推荐'), 'bad'))
  await open()
  edit.mockImplementationOnce(() => {
    change('count', '30')
    return document.body.innerHTML
  })
  await open()
  expect(callHandler).toHaveBeenCalledWith('showToast', '最多 20')
  edit.mockImplementationOnce(() => {
    cache.set('线路', '自定义')
    return document.body.innerHTML
  })
  await open()
  expect(callHandler).toHaveBeenCalledWith('showToast', '设置已变化，请重新打开')
  expect(callHandler).not.toHaveBeenCalledWith('refreshExplore')
  expect(cache.get('线路')).toBe('自定义')
})

it('恢复默认期间读取菜单，线路与地址来自同一次提交', async () => {
  const { target, cache, callHandler } = setup()
  cache.set('线路', '自定义')
  cache.set('地址', 'https://example.org')
  const started = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  const handler = callHandler.getMockImplementation()!
  callHandler.mockImplementation(async (name, key, value) => {
    if (name === 'cache.remove' && key === '线路') {
      started.resolve()
      await release.promise
    }
    return handler(name, key, value)
  })
  const reset = runInNewContext(action('reset'), target)
  await started.promise
  const menu = target.getfinds()
  await new Promise(resolve => setImmediate(resolve))
  release.resolve()
  await reset
  const [route, address] = JSON.parse(await menu)
  expect([route.default, address.default]).toEqual(['推荐', ''])
})

it('网页提交期间触发原生恢复，按顺序完成并保留无关缓存', async () => {
  const { open, target, change, callHandler, cache, edit, document } = setup()
  cache.set('数量', '11')
  edit.mockImplementation(() => {
    change('count', '15')
    document.querySelector<HTMLInputElement>('[role=switch]')!.click()
    return document.body.innerHTML
  })
  const handler = callHandler.getMockImplementation()!
  const started = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  callHandler.mockImplementation(async (name, key, value) => {
    const result = await handler(name, key, value)
    if (name === 'cache.set' && key === '数量') {
      started.resolve()
      await release.promise
    }
    return result
  })
  const saving = open()
  await started.promise
  const resetting = runInNewContext(action('reset'), target)
  await new Promise(resolve => setImmediate(resolve))
  release.resolve()
  await Promise.all([saving, resetting])
  expect(callHandler).toHaveBeenCalledWith('showToast', '设置已保存，当前列表可手动刷新')
  expect(cache).toEqual(new Map([
    ['其他', '保留'],
  ]))
})

it('读取失败不打开，部分写入失败回滚，重试后刷新失败只提示手动刷新', async () => {
  const { open, change, callHandler, cache, edit, document } = setup()
  const handler = callHandler.getMockImplementation()!
  let fail = 'cache.get'
  callHandler.mockImplementation(async (name, key, value) => {
    if (name === fail && (name !== 'cache.set' || key === '提示')) {
      fail = ''
      throw new Error('private-data')
    }
    return handler(name, key, value)
  })
  await open()
  expect(edit).not.toHaveBeenCalled()
  expect(callHandler).toHaveBeenCalledWith('showToast', '读取设置失败，请重试')
  cache.set('数量', '11')
  edit.mockImplementation(() => {
    change('count', '15')
    document.querySelector<HTMLInputElement>('[role=switch]')!.click()
    return document.body.innerHTML
  })
  fail = 'cache.set'
  await open()
  expect(cache.get('数量')).toBe('11')
  expect(callHandler).not.toHaveBeenCalledWith('refreshExplore')
  expect(callHandler).toHaveBeenCalledWith('showToast', '保存设置失败，请重试')
  fail = 'refreshExplore'
  await open()
  expect(cache.get('数量')).toBe('15')
  expect(cache.get('提示')).toBe('关')
  expect(callHandler).toHaveBeenCalledWith('showToast', '设置已保存，请手动刷新发现页')
  expect(JSON.stringify(callHandler.mock.calls.filter(([name]) => name === 'log' || name === 'showToast'))).not.toContain('private-data')
})

it('恢复默认时旧回滚迟到，重试仍能完整清除自定义线路', async () => {
  const { target, cache, callHandler } = setup()
  vi.useFakeTimers()
  cache.set('线路', '自定义')
  cache.set('地址', 'https://example.org')
  const handler = callHandler.getMockImplementation()!
  const rollback = Promise.withResolvers<void>()
  let fail = true
  callHandler.mockImplementation(async (name, key, value) => {
    if (name === 'cache.remove' && key === '地址' && fail) {
      fail = false
      throw new Error('删除失败')
    }
    if (name === 'cache.set' && key === '线路')
      await rollback.promise
    return handler(name, key, value)
  })
  const first = runInNewContext(action('reset'), target)
  await vi.advanceTimersByTimeAsync(3000)
  await first
  const retry = runInNewContext(action('reset'), target)
  await vi.advanceTimersByTimeAsync(0)
  rollback.resolve()
  await retry
  await vi.advanceTimersByTimeAsync(0)
  expect(cache.has('线路')).toBe(false)
  expect(cache.has('地址')).toBe(false)
})

it('独立页面删除已生效但桥接拒绝时，设置恢复原值并保留失败', async () => {
  const { target, cache, callHandler, document } = setup()
  target.Event = document.defaultView!.Event
  document.body.innerHTML = '<div id="qysg-page"></div>'
  cache.set('线路', '备用')
  const handler = callHandler.getMockImplementation()!
  callHandler.mockImplementation(async (name, key, value) => {
    const result = await handler(name, key, value)
    if (name === 'cache.remove' && key === '线路')
      throw new Error('确认失败')
    return result
  })
  let failure: unknown
  await startPage(async (ctx) => {
    failure = await settings.reset(ctx).catch(error => error)
  }, { id: 'settings', name: '设置', url: 'https://example.org' }, 'test')
  expect(failure).toMatchObject({ code: 'transport' })
  expect(cache.get('线路')).toBe('备用')
})

it('原生删除生效后拒绝且补偿失败，提示重新核对设置', async () => {
  const { target, cache, callHandler } = setup()
  cache.set('线路', '备用')
  const handler = callHandler.getMockImplementation()!
  callHandler.mockImplementation(async (name, key, value) => {
    if (name === 'cache.set')
      throw new Error('恢复失败')
    const result = await handler(name, key, value)
    if (name === 'cache.remove')
      throw new Error('删除未确认')
    return result
  })
  await runInNewContext(action('reset'), target)
  expect(callHandler).toHaveBeenCalledWith('showToast', '设置状态未确认，请重新打开核对设置')
})

it('原生恢复等待删除超时时只提示核对设置', async () => {
  const { target, cache, callHandler } = setup()
  vi.useFakeTimers()
  cache.set('数量', '11')
  const handler = callHandler.getMockImplementation()!
  callHandler.mockImplementation(async (name, key, value) => {
    if (name === 'cache.remove')
      return new Promise<never>(() => {})
    return handler(name, key, value)
  })
  const reset = runInNewContext(action('reset'), target)
  await vi.advanceTimersByTimeAsync(3000)
  await reset
  expect(callHandler.mock.calls.filter(([name]) => name === 'showToast')).toEqual([
    ['showToast', '保存结果未确认，请重新打开核对设置'],
  ])
})

it.each(['写入', '并发修改', '刷新'])('%s 等待超时时保留正确的设置与提示', async (stage) => {
  const { open, change, callHandler, cache, edit, document } = setup()
  vi.useFakeTimers()
  const handler = callHandler.getMockImplementation()!
  const pending = Promise.withResolvers<void>()
  callHandler.mockImplementation(async (name, key, value) => {
    if (stage === '刷新' && name === 'refreshExplore')
      await pending.promise
    if (stage !== '刷新' && name === 'cache.set' && key === '提示') {
      if (stage === '并发修改')
        cache.set('数量', '18')
      await pending.promise
      throw new Error('late rejection')
    }
    return handler(name, key, value)
  })
  cache.set('数量', '11')
  edit.mockImplementation(() => {
    change('count', '15')
    document.querySelector<HTMLInputElement>('[role=switch]')!.click()
    return document.body.innerHTML
  })
  const action = open()
  await vi.advanceTimersByTimeAsync(30000)
  await action
  pending.resolve()
  await vi.advanceTimersByTimeAsync(0)
  const messages = callHandler.mock.calls.filter(([name]) => name === 'showToast').map(([, text]) => text)
  if (stage === '刷新') {
    expect(cache.get('数量')).toBe('15')
    expect(cache.get('提示')).toBe('关')
    expect(messages).toEqual(['设置已保存，请手动刷新发现页'])
  }
  else {
    expect(cache.get('数量')).toBe(stage === '写入'
      ? '11'
      : '18')
    expect(messages).toEqual([
      expect.stringContaining('核对设置'),
    ])
    expect(callHandler).not.toHaveBeenCalledWith('refreshExplore')
  }
  expect(cache.get('其他')).toBe('保留')
})

it.each(['迟到落盘', '随后修改'])('%s 时只清理仍属于本次提交的值', async (scenario) => {
  const { open, change, callHandler, cache, edit, document } = setup()
  vi.useFakeTimers()
  const handler = callHandler.getMockImplementation()!
  const pending = Promise.withResolvers<void>()
  callHandler.mockImplementation(async (name, key, value) => {
    if (name === 'cache.set' && key === '数量' && value === '15') {
      await pending.promise
      await handler(name, key, value)
      if (scenario === '随后修改')
        cache.set(key, '18')
      return
    }
    return handler(name, key, value)
  })
  cache.set('数量', '11')
  edit.mockImplementation(() => {
    change('count', '15')
    return document.body.innerHTML
  })
  const action = open()
  await vi.advanceTimersByTimeAsync(30000)
  await action
  pending.resolve()
  await vi.advanceTimersByTimeAsync(0)
  expect(cache.get('数量')).toBe(scenario === '迟到落盘'
    ? '11'
    : '18')
  expect(callHandler.mock.calls.filter(([name]) => name === 'showToast')).toHaveLength(1)
  expect(callHandler).not.toHaveBeenCalledWith('refreshExplore')
})
