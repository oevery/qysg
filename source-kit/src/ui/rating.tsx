import styles from './rating.module.css'

export interface RatingValue {
  value: number
  max?: number
}

export function Rating({ value, max = 5, compact }: RatingValue & { compact?: boolean }) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0 || value < 0 || value > max)
    return null
  return (
    <span class={styles.rating} role="img" aria-label={`评分 ${value} 分，满分 ${max} 分`}>
      {compact
        ? <span class={styles.compact}>{`★ ${value}`}</span>
        : (
            <span class={styles.stars}>
              ★★★★★
              <span style={{ width: `${value / max * 100}%` }}>★★★★★</span>
            </span>
          )}
    </span>
  )
}
