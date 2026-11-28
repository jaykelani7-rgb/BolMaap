import { ArrowLeft, ArrowRight, Check, ListOrdered, SkipForward, SlidersHorizontal, X } from 'lucide-react'
import { BlouseDraft } from '@/components/BlouseDraft'
import { MeasureValue, type Unit } from '@/components/MeasureValue'
import type { VoicePhase } from '@/hooks/useVoice'
import { FIELD_KEYS, FIELD_MAP, FIELDS, type FieldKey, type Measurements } from '@/lib/fields'
import { formatInches } from '@/lib/format'
import { cx } from '@/lib/palette'
import type { GuidedProgress, HeldValue } from '@/lib/session'
import styles from './GuidedStage.module.css'

export function PointStrip({
  measurements,
  guided,
  onSelect,
}: {
  measurements: Measurements
  guided: GuidedProgress
  onSelect: (field: FieldKey) => void
}) {
  return (
    <ol className={styles.strip} aria-label="Fit pass progress">
      {FIELDS.map((field, index) => {
        const value = measurements[field.key]
        const current = !guided.done && index === guided.index
        const skipped = guided.skipped.includes(field.key) && value === null
        return (
          <li key={field.key}>
            <button
              type="button"
              className={cx(styles.point, current && styles.pointNow, value !== null && styles.pointDone, skipped && styles.pointSkipped)}
              onClick={() => onSelect(field.key)}
              aria-current={current ? 'step' : undefined}
              aria-label={`${field.label}: ${value === null ? (skipped ? 'skipped' : 'not recorded') : formatInches(value)}. Go to this point.`}
            >
              <span className={styles.pointLabel}>{field.short}</span>
              <span className={styles.pointValue}>{value === null ? (skipped ? 'skip' : '—') : formatInches(value, false)}</span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

interface StageProps {
  guided: GuidedProgress
  measurements: Measurements
  previous: Measurements | null
  held: HeldValue | null
  phase: VoicePhase
  unit: Unit
  onSelect: (field: FieldKey) => void
  onAdjust: (field: FieldKey) => void
  onConfirm: (accept: boolean) => void
  onBack: () => void
  onSkip: () => void
  onReview: () => void
  onEnd: () => void
}

export function GuidedStage({
  guided,
  measurements,
  previous,
  held,
  phase,
  unit,
  onSelect,
  onAdjust,
  onConfirm,
  onBack,
  onSkip,
  onReview,
  onEnd,
}: StageProps) {
  const field = guided.done ? null : FIELD_KEYS[guided.index]
  const recorded = FIELD_KEYS.filter((key) => measurements[key] !== null).length
  const missing = FIELD_KEYS.filter((key) => measurements[key] === null)

  return (
    <section className={cx(styles.stage, phase === 'listening' && styles.stageListening)} aria-label="Guided fit pass" aria-live="polite">
      <div className={styles.top}>
        <p className={styles.kicker}>
          <span className={styles.liveDot} aria-hidden="true" />
          <ListOrdered size={14} aria-hidden="true" />
          Guided fit pass
        </p>
        <p className={styles.count}>{field ? `Point ${String(guided.index + 1).padStart(2, '0')} / 07` : `${recorded} / 7 recorded`}</p>
        <button type="button" className={styles.exit} onClick={onEnd} aria-label="End guided fit pass">
          <X size={16} strokeWidth={2} aria-hidden="true" />
          <span>End</span>
        </button>
      </div>

      {field ? (
        <div className={styles.body} key={field}>
          <div className={styles.info}>
            <h2 className={styles.field}>
              {FIELD_MAP[field].label} <em>{FIELD_MAP[field].vernacular}</em>
            </h2>
            <div className={styles.readout}>
              {held?.field === field ? (
                <span className={styles.heldValue}>
                  <MeasureValue value={held.value} unit={unit} size="xl" />
                  <span className={styles.heldMark}>?</span>
                </span>
              ) : measurements[field] !== null ? (
                <MeasureValue value={measurements[field]} unit={unit} size="xl" />
              ) : (
                <span className={styles.awaiting}>{phase === 'listening' ? 'Listening…' : 'Say the value'}</span>
              )}
            </div>
            <div className={styles.lastRow}>
              <p className={styles.last}>
                {previous?.[field] === null || previous?.[field] === undefined ? 'No earlier fitting' : <>Last fitting <b>{formatInches(previous[field])}</b></>}
              </p>
              <button type="button" className={styles.adjust} onClick={() => onAdjust(field)}>
                <SlidersHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
                Adjust
              </button>
            </div>
            {held?.field === field && (
              <div className={styles.check} role="alert">
                <p className={styles.checkText}>
                  {held.reason === 'jump' && held.previous !== null
                    ? `Last fitting was ${formatInches(held.previous)}. Please check this change.`
                    : 'This value is outside the usual range. Please check it.'}
                </p>
                <div className={styles.checkActions}>
                  <button type="button" className={styles.yes} onClick={() => onConfirm(true)}>
                    <Check size={15} aria-hidden="true" />
                    Yes, {formatInches(held.value)}
                  </button>
                  <button type="button" className={styles.no} onClick={() => onConfirm(false)}>
                    <X size={15} aria-hidden="true" />
                    No, say again
                  </button>
                </div>
              </div>
            )}
            <div className={styles.stepActions}>
              <button type="button" className={styles.secondary} onClick={onBack} disabled={guided.index === 0}>
                <ArrowLeft size={15} aria-hidden="true" />
                Back
              </button>
              <button type="button" className={styles.secondary} onClick={onSkip}>
                <SkipForward size={15} aria-hidden="true" />
                Skip
              </button>
            </div>
          </div>
          <figure className={styles.map} aria-hidden="true">
            <BlouseDraft measurements={measurements} current={field} compact />
          </figure>
        </div>
      ) : (
        <div className={styles.done}>
          <h2 className={styles.doneTitle}>Every point <em>visited.</em></h2>
          <p className={styles.doneText}>
            {missing.length === 0
              ? 'All seven measurements are recorded. Review the order and save it.'
              : `${recorded} of 7 recorded. Choose a skipped point to measure it, or review and finish later.`}
          </p>
          {missing.length > 0 && (
            <div className={styles.doneChips}>
              {missing.map((key) => (
                <button key={key} type="button" className={styles.doneChip} onClick={() => onSelect(key)}>
                  {FIELD_MAP[key].label}
                  {guided.skipped.includes(key) && <span>skipped</span>}
                </button>
              ))}
            </div>
          )}
          <button type="button" className={styles.review} onClick={onReview}>
            <Check size={17} strokeWidth={2} aria-hidden="true" />
            Review &amp; save
            <ArrowRight size={17} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      <ol className={styles.ticks} aria-hidden="true">
        {FIELD_KEYS.map((key, index) => (
          <li key={key} className={cx(measurements[key] !== null && styles.tickDone, guided.skipped.includes(key) && measurements[key] === null && styles.tickSkipped, !guided.done && index === guided.index && styles.tickNow)} />
        ))}
      </ol>
    </section>
  )
}
