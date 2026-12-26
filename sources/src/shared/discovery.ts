import type { SourceContext } from '@oevery/qysg-source-kit'
import { action, find, SourceError } from '@oevery/qysg-source-kit'

// 由 App 直开，避免上层 startBrowser 等待关闭时延迟详情里的后续动作。
export function discoveryPage<Name extends string>(
  ctx: SourceContext<Name>,
  page: NoInfer<Name>,
  title: string,
  tab?: string,
  width?: 'half',
) {
  try {
    const url = ctx.page.url(page, {
      title,
      input: tab
        ? { tab }
        : undefined,
    })
    return find.webview(title, url, { width })
  }
  catch (error) {
    // 未编译页面的 Node 回放保留原有菜单动作。
    if (error instanceof SourceError && error.code === 'unsupported' && error.context.field === 'page')
      return find.button(title, action(page, tab), width)
    throw error
  }
}
