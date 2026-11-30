import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, CircleAlert, Minus, Plus, Volume2 } from 'lucide-react'
import { MeasureValue, type Unit } from '@/components/MeasureValue'
import { Sheet } from '@/components/Sheet'
import { FIELD_MAP, FIELDS, type FieldKey, type Measurements } from '@/lib/fields'
import { formatInches, orderLabel } from '@/lib/format'
import { cx } from '@/lib/palette'
import styles from './Sheets.module.css'

/* ------------------------------------------------------------------ */
/* Hand adjustment                                                     */
/* ------------------------------------------------------------------ */

interface EditProps {
  field: FieldKey | null
  current: number | null
  previous: number | null
  unit: Unit
  onClose: () => void
  onSet: (value: number | null) => void
}

function EditBody({ field, current, previous, unit, onSet }: Omit<EditProps, 'field' | 'onClose'> & { field: FieldKey }) {
  const f = FIELD_MAP[field]
  const min = Math.max(1, Math.floor(f.range[0] - 4))
  const max = Math.ceil(f.range[1] + 4)
  const clamp = (v: number) => Math.min(max, Math.max(min, v))
  const [value, setValue] = useState(() => clamp(current ?? previous ?? Math.round(((f.range[0] + f.range[1]) / 2) * 2) / 2))
  const step = (delta: number) => setValue((v) => clamp(Math.round((v + delta) * 4) / 4))
  const inches = Array.from({ length: max - min }, (_, i) => min + i)
  const dense = inches.length > 16
  const changed = current !== null && value !== current

  return (
    <div className={styles.body}>
      <p className={styles.kicker}>{f.index} · Adjust by hand</p>
      <h2 id="edit-title" className={styles.title}>
        {f.label} <em>{f.vernacular}</em>
      </h2>

      <div className={styles.readout}>
        <button type="button" className={styles.step} onClick={() => step(-0.25)} aria-label="Decrease by a quarter inch">
          <Minus size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>¼</span>
        </button>
        <output className={styles.big} aria-live="polite">
          <MeasureValue value={value} unit={unit} size="xl" />
        </output>
        <button type="button" className={styles.step} onClick={() => step(0.25)} aria-label="Increase by a quarter inch">
          <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>¼</span>
        </button>
      </div>

      <div className={styles.tape}>
        <div className={styles.tapeTrack} aria-hidden="true">
          {inches.map((n) => (
            <span key={n} className={styles.tapeInch}>
              {(!dense || n % 2 === 0) && <b>{n}</b>}
            </span>
          ))}
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={0.25}
          value={value}
          onChange={(e) => setValue(Number(e.target.value))}
          className={styles.range}
          aria-label={`${f.label} in inches`}
        />
      </div>

      <p className={cx(styles.meta, changed && styles.metaChange)}>
        {changed ? (
          <>
            <s>{formatInches(current)}</s>
            <ArrowRight size={12} strokeWidth={2} aria-label="to" />
            {formatInches(value)} — will be marked as a correction
          </>
        ) : current !== null ? (
          'Current value'
        ) : previous !== null ? (
          `Last fitting: ${formatInches(previous)}`
        ) : (
          `Usual range ${f.range[0]}–${f.range[1]}″`
        )}
      </p>

      <div className={styles.actions}>
        <button type="button" className={styles.ghost} onClick={() => onSet(null)} disabled={current === null}>
          Clear
        </button>
        <button type="button" className={styles.primary} onClick={() => onSet(value)} disabled={value === current}>
          Set {formatInches(value)}
        </button>
      </div>
    </div>
  )
}

export function EditSheet({ field, onClose, ...rest }: EditProps) {
  return (
    <Sheet open={field !== null} onClose={onClose} labelledBy="edit-title">
      {field && <EditBody key={field} field={field} {...rest} />}
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */
/* Confirmation                                                        */
/* ------------------------------------------------------------------ */

interface ConfirmProps {
  open: boolean
  number: number
  customer: string
  garment: string
  notes: string
  measurements: Measurements
  readingField: FieldKey | null
  speaking: boolean
  readBackFresh: boolean
  onClose: () => void
  onReadBack: () => void
  onConfirm: () => void
}

function ConfirmBody({
  number,
  customer,
  garment,
  notes,
  measurements,
  readingField,
  speaking,
  readBackFresh,
  onReadBack,
  onConfirm,
}: Omit<ConfirmProps, 'open' | 'onClose'>) {
  const [saving, setSaving] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const missing = FIELDS.filter((f) => measurements[f.key] === null)

  const confirm = () => {
    setSaving(true)
    timer.current = window.setTimeout(onConfirm, 1100)
  }

  return (
    <div className={styles.body}>
      <p className={styles.kicker}>Confirm order · {orderLabel(number)}</p>
      <h2 id="confirm-title" className={styles.title}>
        {customer || 'Walk-in customer'} <em>{garment.toLowerCase()}</em>
      </h2>

      {notes.trim() && <p className={styles.notePreview}><strong>Notes</strong>{notes}</p>}

      <ol className={styles.list}>
        {FIELDS.map((f) => {
          const value = measurements[f.key]
          return (
            <li key={f.key} className={cx(styles.row, readingField === f.key && styles.rowReading, value === null && styles.rowMissing)}>
              <span className={styles.rowIndex}>{f.index}</span>
              <span className={styles.rowLabel}>{f.label}</span>
              <span className={styles.leader} aria-hidden="true" />
              <span className={styles.rowValue}>
                {value === null ? 'not recorded' : <MeasureValue value={value} size="sm" />}
              </span>
            </li>
          )
        })}
      </ol>

      {missing.length > 0 ? (
        <p className={styles.warn}>
          <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
          {missing.map((f) => f.label).join(', ')} {missing.length === 1 ? 'is' : 'are'} not recorded. You can save now
          and add {missing.length === 1 ? 'it' : 'them'} at the next fitting.
        </p>
      ) : (
        <p className={styles.ok}>
          <Check size={15} strokeWidth={2} aria-hidden="true" />
          All seven measurements recorded.
        </p>
      )}
      <p className={cx(styles.readState, readBackFresh && styles.readStateOk)}>
        {speaking ? 'Reading back now…' : readBackFresh ? 'Read back to you after the last change.' : 'Not read back since the last change.'}
      </p>

      <div className={styles.actions}>
        <button type="button" className={styles.ghost} onClick={onReadBack} disabled={saving}>
          <Volume2 size={17} strokeWidth={1.75} aria-hidden="true" />
          {speaking ? 'Reading…' : 'Read back'}
        </button>
        <button type="button" className={cx(styles.primary, styles.save, saving && styles.saving)} onClick={confirm} disabled={saving}>
          <span className={styles.stitch} aria-hidden="true" />
          {saving ? (
            <span className={styles.saveLabel}>Stitching into the ledger…</span>
          ) : (
            <span className={styles.saveLabel}>
              <Check size={18} strokeWidth={2} aria-hidden="true" />
              Confirm &amp; save
            </span>
          )}
        </button>
      </div>
    </div>
  )
}

export function ConfirmSheet({ open, onClose, ...rest }: ConfirmProps) {
  return (
    <Sheet open={open} onClose={onClose} labelledBy="confirm-title">
      {open && <ConfirmBody {...rest} />}
    </Sheet>
  )
}
