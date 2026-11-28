import { cx } from '@/lib/palette'
import styles from './Brand.module.css'

/** A tape-measure housing with its tongue drawn out — the BolMaap mark. */
export function LogoMark({ size = 28, inverse = false }: { size?: number; inverse?: boolean }) {
  const body = inverse ? 'var(--ivory)' : 'var(--forest)'
  const ring = inverse ? 'var(--forest)' : 'var(--ivory)'
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={styles.mark}>
      <rect x="12" y="19.4" width="17.4" height="6.4" rx="0.8" fill="var(--tape)" />
      <g stroke="var(--ink)" strokeWidth="0.85" strokeLinecap="square">
        <line x1="17.5" y1="19.6" x2="17.5" y2="22.8" />
        <line x1="20.25" y1="19.6" x2="20.25" y2="21.4" />
        <line x1="23" y1="19.6" x2="23" y2="22.8" />
        <line x1="25.75" y1="19.6" x2="25.75" y2="21.4" />
      </g>
      <rect x="28.6" y="17.8" width="2.2" height="9.6" rx="0.6" fill="var(--ink)" />
      <circle cx="12.5" cy="15" r="11.5" fill={body} />
      <circle cx="12.5" cy="15" r="5.2" fill="none" stroke={ring} strokeWidth="1.3" />
      <circle cx="12.5" cy="15" r="1.7" fill="var(--vermilion)" />
    </svg>
  )
}

export function Wordmark({ inverse = false, compact = false }: { inverse?: boolean; compact?: boolean }) {
  return (
    <span className={cx(styles.wordmark, inverse && styles.inverse)} aria-label="BolMaap">
      <LogoMark size={compact ? 24 : 28} inverse={inverse} />
      <span className={styles.word} aria-hidden="true">
        Bol<em>Maap</em>
      </span>
      {!compact && (
        <span className={styles.deva} aria-hidden="true" lang="hi">
          बोल·माप
        </span>
      )}
    </span>
  )
}
