/** 保留站点时间和原始精度，默认显示到分钟。接受 ISO 日期、日期时间。 */
export function formatDateTime(value?: string | null, precision: 'date' | 'minute' | 'second' = 'minute') {
  const match = value?.match(/^(\d{4}-\d\d-\d\d)(?:[T ]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?)?$/)
  if (!match || !Number.isFinite(Date.parse(match[1])) || new Date(match[1]).toISOString().slice(0, 10) !== match[1])
    return ''
  if (!match[2] || precision === 'date')
    return match[1]
  const seconds = precision === 'second' && match[4]
    ? `:${match[4]}`
    : ''
  return `${match[1]} ${match[2]}:${match[3]}${seconds}`
}

export function isValidCount(value?: number | null): value is number {
  return value != null && Number.isSafeInteger(value) && value >= 0
}

/** 仅用于展示，保留有效零值。 */
export function formatWordCount(value?: number | null, compact = false) {
  if (!isValidCount(value))
    return ''
  return compact && value >= 10000
    ? `${Math.round(value / 1000) / 10} 万字`
    : `${value.toLocaleString('en-US')} 字`
}

/** 跳过空项，用间隔号组合单行信息。 */
export function formatMeta(values: (string | number | undefined | null)[]) {
  return values.filter(value => value != null && value !== '').join(' · ')
}

export function escape(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}
