import { fractionParts, toCentimetres } from '@/lib/format'
import { cx } from '@/lib/palette'
import styles from './MeasureValue.module.css'

export type Unit = 'in' | 'cm'

interface Props {
  value: number | null
  unit?: Unit
  size?: 'xl' | 'lg' | 'md' | 'sm'
  className?: string
}

/** The inch mark, drawn rather than typed so it is consistent in every font. */
function InchMark() {
  return (
    <svg className={styles.inch} viewBox="0 0 10 12" aria-hidden="true">
      <path d="M3.6 0.6 L2 6.6 M8 0.6 L6.4 6.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

/** Typesets a measurement with a stacked fraction: 5¼″ becomes 5 + ¹⁄₄ + ″. */
export function MeasureValue({ value, unit = 'in', size = 'lg', className }: Props) {
  if (value === null) {
    return (
      <span className={cx(styles.value, styles[size], styles.empty, className)} aria-label="Not recorded">
        <span className={styles.dash} />
      </span>
    )
  }

  if (unit === 'cm') {
    const cm = toCentimetres(value)
    return (
      <span className={cx(styles.value, styles[size], className)} aria-label={`${cm} centimetres`}>
        <span className={styles.whole}>{cm}</span>
        <span className={styles.unit}>cm</span>
      </span>
    )
  }

  const p = fractionParts(value)
  const label = `${p.whole}${p.num ? ` and ${p.num}/${p.den}` : ''} inches`
  return (
    <span className={cx(styles.value, styles[size], className)} aria-label={label}>
      {p.whole && <span className={styles.whole}>{p.whole}</span>}
      {p.num && (
        <span className={styles.frac} aria-hidden="true">
          <span className={styles.num}>{p.num}</span>
          <span className={styles.den}>{p.den}</span>
        </span>
      )}
      <InchMark />
    </span>
  )
}
