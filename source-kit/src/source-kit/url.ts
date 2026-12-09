/**
 * 替换模板中的 `{{name}}` 占位符（同时处理 URL 编码后的 `%7B%7Bname%7D%7D` 变体）
 *
 * @param template - 含占位符的字符串
 * @param vars - 键值对，值会被转为字符串后替换对应的 `{{key}}`
 *
 * @example
 * ```ts
 * replacePlaceholders('/search?q={{key}}&p={{page}}', { key: '测试', page: 1 })
 * // => '/search?q=测试&p=1'
 * ```
 */
export function replacePlaceholders(template: string, vars: Record<string, string | number>): string {
  let result = template
  for (const [name, value] of Object.entries(vars)) {
    const pattern = new RegExp(`\\{\\{${name}\\}\\}|%7B%7B${name}%7D%7D`, 'g')
    result = result.replace(pattern, () => String(value))
  }
  return result
}

/**
 * 替换 `{{page}}` 占位符，或在绝对 URL 中设置指定的查询字段。
 *
 * @param url - 含 `{{page}}` 占位符的 URL
 * @param page - 页码
 * @param queryKey - 指定时用 URLSearchParams 更新该字段，其余查询字段保留。
 */
export function resolvePagination(url: string, page: number, queryKey?: string): string {
  if (queryKey === undefined)
    return replacePlaceholders(url, { page })
  const target = new URL(url)
  target.searchParams.set(queryKey, String(page))
  return target.href
}

/**
 * 使用显式基准解析相对 URL。
 * @param base - 基础 URL（如书源主页 URL）
 * @param relative - 需要处理的 URL（可能是相对路径）
 * @returns 解析后的 URL。缺少基准或地址时返回空串，解析失败时返回原地址。
 */
export function resolveUrl(base: string, relative: string): string {
  try {
    if (!base || !relative)
      return ''
    return new URL(relative, base).href
  }
  catch {
    return relative
  }
}
