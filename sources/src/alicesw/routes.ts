import type { Find, SourceContext } from '@oevery/qysg-source-kit'
import { find, SourceError } from '@oevery/qysg-source-kit'
import { action, settingsPage } from '@oevery/qysg-source-kit/ui'

export const baseUrl = 'https://www.alicesw.com'
const recommended = 'https://www.alicesw6.homes'
const invalidAddress = '自定义地址无效，请重新填写或恢复默认'
const presets = ['推荐', '官方'] as const
const settings = find.settings({
  route: find.select({
    title: '访问线路',
    options: [...presets, '自定义'],
    default: '推荐',
    width: 'half',
    action: action('routeChanged'),
  }),
  address: find.input({ title: '自定义地址' }),
})

function customOrigin(address: string) {
  if (!/^https:\/\/[^/?#@\s\\]+\/?$/i.test(address))
    return
  try {
    return new URL(address).origin
  }
  catch {
    return undefined
  }
}

async function selection(ctx: SourceContext) {
  try {
    const { route, address } = await settings.read(ctx)
    const custom = customOrigin(address)
    const origin = { 推荐: recommended, 官方: baseUrl, 自定义: custom }[route]
    return { route, origin, custom }
  }
  catch (error) {
    if (error instanceof SourceError && error.code === 'unsupported' && error.context.field === 'cache')
      return { route: '推荐' as const, origin: recommended, custom: undefined }
    throw error
  }
}

export async function originFor(ctx: SourceContext) {
  const { origin } = await selection(ctx)
  if (!origin) {
    ctx.notify(invalidAddress)
    ctx.require(false, 'route.address', 'operation')
  }
  return origin!
}

export async function routeEntries(ctx: SourceContext): Promise<Find[]> {
  const entries: Find[] = []
  let editLabel = '书源设置'
  try {
    const { route, origin, custom } = await selection(ctx)
    const field = settings.fields.route
    entries.push({
      ...field,
      options: custom || route === '自定义'
        ? field.options
        : presets,
      default: route,
    })
    if (!origin)
      editLabel = '修复自定义地址'
  }
  catch (error) {
    if (!(error instanceof SourceError && error.code === 'transport' && error.context.field === 'cache'))
      throw error
    ctx.notify('无法读取线路设置，请刷新发现页重试')
  }
  return [
    ...entries,
    find.button(editLabel, action('editRoute'), 'half'),
    find.button('官方发布页', action('publishPage'), 'half'),
    find.button('恢复默认', action('resetRoute'), 'half'),
  ]
}

function message({ route }: { route: string }) {
  return `当前线路为${route}，请点右上角刷新列表`
}

async function refreshRoute(ctx: SourceContext, current: { route: string }, invalid = false) {
  let feedback = message(current)
  try {
    await ctx.refreshExplore()
  }
  catch {
    feedback = `当前线路为${current.route}，请手动刷新发现页`
  }
  ctx.notify(invalid ? invalidAddress : feedback)
}

export const routeActions = {
  async publishPage(ctx: SourceContext) {
    await ctx.browser.start({ title: '官方发布页', url: 'https://www.alicesw.me/' })
  },
  async routeChanged(ctx: SourceContext) {
    const current = await selection(ctx)
    await refreshRoute(ctx, current, !current.origin)
  },
  async editRoute(ctx: SourceContext) {
    await settingsPage(ctx, settings, {
      title: '书源设置',
      controls: {
        address: {
          type: 'url',
          format: 'https-origin',
          required: true,
          when: { key: 'route', value: '自定义' },
          placeholder: recommended,
          hint: '仅填写可信站点的 HTTPS 根地址，切换后需在该站点单独登录。',
        },
      },
      savedMessage: message,
    })
  },
  async resetRoute(ctx: SourceContext) {
    const values = await settings.reset(ctx)
    await refreshRoute(ctx, values)
  },
}
