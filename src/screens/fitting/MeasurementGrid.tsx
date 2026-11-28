import { ArrowRight, ListOrdered, Volume2 } from 'lucide-react'
import { MeasureValue, type Unit } from '@/components/MeasureValue'
import { TapeProgress } from '@/components/Tape'
import { countRecorded, FIELDS, isWithinRange, type FieldKey, type Measurements } from '@/lib/fields'
import { formatInches } from '@/lib/format'
import type { Correction } from '@/lib/orders'
import { cx } from '@/lib/palette'
import styles from './MeasurementGrid.module.css'

interface Props {
  measurements: Measurements
  corrections: Partial<Record<FieldKey, Correction>>
  flash: { fields: FieldKey[]; key: number }
  readingField: FieldKey | null
  /** Value awaiting a field during clarification. */
  pendingValue: number | null
  previous: Measurements | null
  unit: Unit
  guided: boolean
  onToggleGuided: () => void
  onSelect: (field: FieldKey) => void
}

export function MeasurementGrid({
  measurements,
  corrections,
  flash,
  readingField,
  pendingValue,
  previous,
  unit,
  guided,
  onToggleGuided,
  onSelect,
}: Props) {
  const recorded = countRecorded(measurements)
  const assigning = pendingValue !== null

  return (
    <div className={cx(styles.grid, assigning && styles.assigning)} role="list" aria-label="Measurements">
      {FIELDS.map((f) => {
        const value = measurements[f.key]
        const correction = corrections[f.key]
        const showCorrection = correction && value !== null && correction.to === value
        const flashing = flash.fields.includes(f.key)
        const reading = readingField === f.key
        const plausible = assigning && isWithinRange(f.key, pendingValue)
        const prev = previous?.[f.key] ?? null
        const label = assigning
          ? `Set ${f.label} to ${formatInches(pendingValue)}`
          : `${f.label}: ${value === null ? 'not recorded' : formatInches(value)}. Adjust by hand.`

        return (
          <div role="listitem" key={f.key} className={styles.item}>
            <button
              type="button"
              className={cx(
                styles.cell,
                reading && styles.reading,
                showCorrection && styles.corrected,
                assigning && styles.target,
                assigning && !plausible && styles.unusual,
              )}
              onClick={() => onSelect(f.key)}
              aria-label={label}
            >
              {flashing && <span key={flash.key} className={styles.flash} aria-hidden="true" />}
              <span className={styles.head}>
                <span className={styles.index}>{f.index}</span>
                <span className={styles.label}>
                  <span className={styles.labelFull}>{f.label}</span>
                  <span className={styles.labelCompact}>{f.compact}</span>
                </span>
                <span className={styles.vern}>{f.vernacular}</span>
              </span>
              <span className={styles.body}>
                <span className={styles.value} key={`${value}`}>
                  <MeasureValue value={value} unit={unit} size="lg" />
                </span>
                {assigning ? (
                  <span className={styles.assign}>
                    <ArrowRight size={11} strokeWidth={2} aria-hidden="true" />
                    {formatInches(pendingValue)}
                    {!plausible && <span className={styles.unusualNote}>unusual</span>}
                  </span>
                ) : showCorrection && correction ? (
                  <span className={styles.change}>
                    <s>{formatInches(correction.from)}</s>
                    <ArrowRight size={10} strokeWidth={2} aria-hidden="true" />
                    <span>{formatInches(correction.to)}</span>
                  </span>
                ) : value === null && prev !== null ? (
                  <span className={styles.prev}>last {formatInches(prev)}</span>
                ) : null}
              </span>
              {reading && <Volume2 size={14} strokeWidth={2} className={styles.readIcon} aria-hidden="true" />}
            </button>
          </div>
        )
      })}

      <div role="listitem" className={cx(styles.item, styles.tally)}>
        <span className={styles.tallyHead}>
          <span className={styles.label}>Recorded</span>
          <span className={styles.tallyCount}>
            {recorded}
            <span>/7</span>
          </span>
        </span>
        <TapeProgress measurements={measurements} />
        <span className={styles.tallyHint}>{assigning ? 'Tap the field this value belongs to' : 'Tap a value to adjust by hand'}</span>
        <button type="button" className={styles.guidedButton} onClick={onToggleGuided} aria-pressed={guided}>
          <ListOrdered size={14} strokeWidth={1.8} aria-hidden="true" />
          Guided fit pass
        </button>
      </div>
    </div>
  )
}
