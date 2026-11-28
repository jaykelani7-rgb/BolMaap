import { FIELDS, type Measurements } from '@/lib/fields'
import { cx } from '@/lib/palette'
import styles from './Tape.module.css'

/** Hairline divider with measuring-tape ticks hanging from it. */
export function TapeRule({ inverse = false, className }: { inverse?: boolean; className?: string }) {
  return <div className={cx(styles.rule, inverse && styles.ruleInverse, className)} aria-hidden="true" />
}

/** A strip of yellow measuring tape with inch numbers and eighth-inch ticks. */
export function TapeStrip({ start = 1, count = 40, className }: { start?: number; count?: number; className?: string }) {
  return (
    <div className={cx(styles.strip, className)} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span className={styles.inch} key={i}>
          <b>{start + i}</b>
        </span>
      ))}
    </div>
  )
}

/** Seven tape segments, one per measurement; recorded ones fill with tape yellow. */
export function TapeProgress({
  measurements,
  inverse = false,
  className,
}: {
  measurements: Measurements
  inverse?: boolean
  className?: string
}) {
  const recorded = FIELDS.filter((f) => measurements[f.key] !== null).length
  return (
    <div
      className={cx(styles.progress, inverse && styles.progressInverse, className)}
      role="progressbar"
      aria-label="Measurements recorded"
      aria-valuemin={0}
      aria-valuemax={FIELDS.length}
      aria-valuenow={recorded}
    >
      {FIELDS.map((f) => (
        <span key={f.key} className={cx(styles.seg, measurements[f.key] !== null && styles.filled)} title={f.label} />
      ))}
    </div>
  )
}
