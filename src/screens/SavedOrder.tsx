import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Mic, Pencil, Square, Volume2 } from 'lucide-react'
import { BlouseDraft } from '@/components/BlouseDraft'
import { MeasureValue } from '@/components/MeasureValue'
import { TapeStrip } from '@/components/Tape'
import { TopBar } from '@/components/TopBar'
import { countRecorded, FIELD_MAP, FIELDS, type FieldKey } from '@/lib/fields'
import { formatInches, formatLongDate, formatShortDate, formatTime, orderLabel } from '@/lib/format'
import type { Order } from '@/lib/orders'
import { cx } from '@/lib/palette'
import { fullReadBack, latestCorrections } from '@/lib/session'
import { getReadLanguagePreference, readAloud } from '@/lib/speech'
import styles from './SavedOrder.module.css'

interface Props {
  order: Order
  justSaved: boolean
  onBack: () => void
  onEdit: () => void
}

export function SavedOrder({ order, justSaved, onBack, onEdit }: Props) {
  const [reading, setReading] = useState<FieldKey | null | undefined>(undefined)
  const cancelRef = useRef<(() => void) | null>(null)
  const confirmed = order.status === 'confirmed'
  const recorded = countRecorded(order.measurements)
  const latest = latestCorrections(order.corrections)
  const speaking = reading !== undefined

  useEffect(() => () => cancelRef.current?.(), [])

  const toggleReadAloud = () => {
    if (speaking) {
      cancelRef.current?.()
      cancelRef.current = null
      setReading(undefined)
      return
    }
    const items = fullReadBack(order.measurements, { customer: order.customer, garment: order.garment })
    setReading(null)
    cancelRef.current = readAloud(items, {
      silent: false,
      language: getReadLanguagePreference(),
      onItem: (i) => setReading(items[i]?.field ?? null),
      onDone: () => {
        cancelRef.current = null
        setReading(undefined)
      },
    })
  }

  return (
    <div className={styles.page}>
      <TopBar
        onBack={onBack}
        backLabel="Workbench"
        title={orderLabel(order.number)}
        right={
          <button type="button" className={styles.topEdit} onClick={onEdit}>
            <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
            {confirmed ? 'Edit' : 'Continue'}
          </button>
        }
      />

      <div className={styles.layout}>
        <article className={cx(styles.slip, justSaved && styles.slipIn)} aria-labelledby="order-name">
          <header className={styles.slipHead}>
            <p className={styles.kicker}>
              <span>Order {orderLabel(order.number)}</span>
              <span>{order.garment}</span>
            </p>
            <h1 id="order-name" className={styles.name}>
              {order.customer}
            </h1>
            <p className={styles.date}>
              {formatLongDate(order.createdAt)}
              <span className={styles.time}>{formatTime(order.createdAt)}</span>
            </p>

            <div
              className={cx(styles.stamp, confirmed ? styles.stampOk : styles.stampDraft, justSaved && styles.stampIn)}
              role="status"
            >
              <span className={styles.stampTop}>{confirmed ? 'Confirmed' : 'Draft'}</span>
              <span className={styles.stampSub}>
                {confirmed
                  ? order.readBack
                    ? 'Read back · verified'
                    : 'Saved without read-back'
                  : `Awaiting confirmation · ${recorded}/7`}
              </span>
              <span className={styles.stampDate}>{formatShortDate(order.updatedAt)}</span>
            </div>
          </header>

          <TapeStrip className={styles.tape} count={24} />

          <section className={styles.table} aria-labelledby="measurements-title">
            <div className={styles.tableHead}>
              <h2 id="measurements-title">Measurements</h2>
              <span className={styles.tableMeta}>Inches · {recorded}/7</span>
              <button
                type="button"
                className={cx(styles.readBtn, speaking && styles.readBtnOn)}
                onClick={toggleReadAloud}
                disabled={recorded === 0}
              >
                {speaking ? (
                  <Square size={11} strokeWidth={0} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Volume2 size={15} strokeWidth={1.75} aria-hidden="true" />
                )}
                {speaking ? 'Stop' : 'Read aloud'}
              </button>
            </div>
            <ol className={styles.rows}>
              {FIELDS.map((f) => {
                const value = order.measurements[f.key]
                const c = latest[f.key]
                const corrected = c && value !== null && c.to === value
                return (
                  <li key={f.key} className={cx(styles.row, reading === f.key && styles.rowReading)}>
                    <span className={styles.index}>{f.index}</span>
                    <span className={styles.label}>
                      {f.label}
                      <i>{f.vernacular}</i>
                    </span>
                    <span className={styles.leader} aria-hidden="true" />
                    {corrected && c && (
                      <span className={styles.was} title="Corrected during fitting">
                        <s>{formatInches(c.from)}</s>
                      </span>
                    )}
                    <span className={cx(styles.value, value === null && styles.valueEmpty)}>
                      {value === null ? 'not taken' : <MeasureValue value={value} size="md" />}
                    </span>
                  </li>
                )
              })}
            </ol>
          </section>

          {order.notes && (
            <section className={styles.section}>
              <h2>Notes</h2>
              <p className={styles.notes}>{order.notes}</p>
            </section>
          )}

          {order.corrections.length > 0 && (
            <section className={styles.section}>
              <h2>Corrections during fitting</h2>
              <ol className={styles.log}>
                {order.corrections.map((c, i) => (
                  <li key={i}>
                    <span className={styles.logField}>{FIELD_MAP[c.field].label}</span>
                    <span className={styles.logChange}>
                      <s>{formatInches(c.from)}</s>
                      <ArrowRight size={11} strokeWidth={2} aria-label="to" />
                      {formatInches(c.to)}
                    </span>
                    <time>{formatTime(c.at)}</time>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <footer className={styles.slipFoot}>
            <span>Sujata Tailors · Sadashiv Peth</span>
            <span>Keep with the cloth</span>
          </footer>
        </article>

        <aside className={styles.aside}>
          <figure className={styles.figure}>
            <BlouseDraft measurements={order.measurements} active={reading ? [reading] : []} />
            <figcaption>
              <span>Pattern draft</span>
              <span>{order.garment} · front &amp; sleeve</span>
            </figcaption>
          </figure>
        </aside>
      </div>

      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={onEdit}>
          {confirmed ? (
            <>
              <Pencil size={17} strokeWidth={1.75} aria-hidden="true" />
              <span>
                Edit<span className={styles.wide}> measurements</span>
              </span>
            </>
          ) : (
            <>
              <Mic size={17} strokeWidth={1.75} aria-hidden="true" />
              Continue fitting
            </>
          )}
        </button>
        <button type="button" className={styles.primary} onClick={onBack}>
          <ArrowLeft size={17} strokeWidth={1.75} aria-hidden="true" />
          Workbench
        </button>
      </div>
    </div>
  )
}
