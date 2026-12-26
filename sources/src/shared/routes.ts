import type { Find, SourceContext } from '@oevery/qysg-source-kit'
import { action, find, openSettings, SourceError } from '@oevery/qysg-source-kit'

export function createRoutes(origins: Record<string, string>, publishUrl: string, hint: string, afterSwitch = '请点右上角刷新列表') {
  const presets = Object.keys(origins)
  const recommended = presets[0]
  const invalidAddress = '自定义地址无效，请重新填写或恢复默认'
  const settings = find.settings({
    route: find.select({
      title: '访问线路',
      options: [...presets, '自定义'],
      default: recommended,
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

  async function selection(ctx: Pick<SourceContext, 'cache' | 'require'>) {
    try {
      const { route, address } = await settings.read(ctx)
      const custom = customOrigin(address)
      const origin = route === '自定义'
        ? custom
        : origins[route]
      return { route, origin, custom }
    }
    catch (error) {
      if (error instanceof SourceError && error.code === 'unsupported' && error.context.field === 'cache')
        return { route: recommended, origin: origins[recommended], custom: undefined }
      throw error
    }
  }

  async function originFor(ctx: Pick<SourceContext, 'cache' | 'require' | 'notify'>) {
    const { origin } = await selection(ctx)
    if (!origin) {
      ctx.notify(invalidAddress)
      ctx.require(false, 'route.address', 'operation')
    }
    return origin!
  }

  async function routeEntries(ctx: SourceContext): Promise<Find[]> {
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
    return `当前线路为${route}，${afterSwitch}`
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

  const routeActions = {
    async publishPage(ctx: SourceContext) {
      await ctx.browser.start({ title: '官方发布页', url: publishUrl })
    },
    async routeChanged(ctx: SourceContext) {
      const current = await selection(ctx)
      await refreshRoute(ctx, current, !current.origin)
    },
    async editRoute(ctx: SourceContext<'settings'>) {
      await openSettings(ctx, settings, {
        title: '书源设置',
        page: 'settings',
        descriptions: { route: origins },
        controls: {
          address: {
            type: 'url',
            format: 'https-origin',
            required: true,
            when: { key: 'route', value: '自定义' },
            placeholder: origins[recommended],
            hint,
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
  return { originFor, routeEntries, routeActions }
}
