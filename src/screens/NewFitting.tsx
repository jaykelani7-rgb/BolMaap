import { useMemo, useState, type FormEvent } from 'react'
import { ArrowRight, Check, History, Mic, Plus } from 'lucide-react'
import { TopBar } from '@/components/TopBar'
import { formatDay, orderLabel } from '@/lib/format'
import { GARMENTS, nextOrderNumber, previousFor, sortByRecent, type Garment, type Order } from '@/lib/orders'
import { cx } from '@/lib/palette'
import styles from './NewFitting.module.css'

interface Props {
  orders: Order[]
  onBack: () => void
  onStart: (form: { customer: string; garment: Garment; notes: string }) => void
}

const TAGS = ['Deep back neck', 'Princess cut', 'Padded', 'Front hooks', 'Elbow sleeves']

export function NewFitting({ orders, onBack, onStart }: Props) {
  const [customer, setCustomer] = useState('')
  const [garment, setGarment] = useState<Garment>('Blouse')
  const [notes, setNotes] = useState('')
  const next = nextOrderNumber(orders)
  const returning = previousFor(orders, customer, null)

  const recent = useMemo(() => {
    const seen = new Set<string>()
    const list: string[] = []
    for (const o of sortByRecent(orders)) {
      const key = o.customer.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      list.push(o.customer)
    }
    // Put the demo customer first so the sample script lines up.
    return list.sort((a, b) => (a === 'Asha Tai' ? -1 : b === 'Asha Tai' ? 1 : 0)).slice(0, 5)
  }, [orders])

  const hasTag = (tag: string) => notes.toLowerCase().includes(tag.toLowerCase())
  const toggleTag = (tag: string) => {
    if (hasTag(tag)) {
      setNotes((n) =>
        n
          .split(/,\s*/)
          .filter((part) => part.trim().toLowerCase() !== tag.toLowerCase())
          .join(', '),
      )
    } else {
      setNotes((n) => (n.trim() ? `${n.trim().replace(/[,.]$/, '')}, ${tag}` : tag))
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    onStart({ customer, garment, notes })
  }

  return (
    <div className={styles.page}>
      <TopBar onBack={onBack} backLabel="Workbench" title={orderLabel(next)} />

      <form className={styles.form} onSubmit={submit}>
        <div className={styles.intro}>
          <p className={styles.kicker}>New fitting</p>
          <h1 className={styles.title}>
            Who are we <em>measuring</em> today?
          </h1>
          <aside className={styles.howto} aria-label="How a fitting works">
            <ol>
              <li>
                <span>01</span>
                <div>
                  <b>Speak</b>
                  <p>“Bust chhattis, kamar tees, sleeve sawa paanch.”</p>
                </div>
              </li>
              <li>
                <span>02</span>
                <div>
                  <b>Hear it back</b>
                  <p>BolMaap reads each value aloud. Correct one by name — “Sleeve saadhe paanch kar do.”</p>
                </div>
              </li>
              <li>
                <span>03</span>
                <div>
                  <b>Confirm</b>
                  <p>Review the sheet once, then save it to the ledger.</p>
                </div>
              </li>
            </ol>
          </aside>
        </div>

        <div className={styles.fields}>
          <div className={styles.field}>
            <label htmlFor="customer" className={styles.label}>
              <span className={styles.num}>01</span> Customer name
            </label>
            <input
              id="customer"
              className={styles.nameInput}
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              placeholder="Asha Tai"
              autoComplete="off"
              autoCapitalize="words"
              spellCheck={false}
              enterKeyHint="go"
            />
            {returning ? (
              <p className={styles.returning}>
                <History size={14} strokeWidth={1.75} aria-hidden="true" />
                Returning customer — last {returning.garment.toLowerCase()} measured{' '}
                {formatDay(returning.updatedAt).toLowerCase()}. Shown for reference.
              </p>
            ) : (
              <p className={styles.hint}>Optional. The name can also be spoken: “Asha tai ka blouse…”</p>
            )}
            {recent.length > 0 && (
              <div className={styles.chips} aria-label="Recent customers">
                {recent.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={cx(styles.chip, customer.toLowerCase() === name.toLowerCase() && styles.chipOn)}
                    onClick={() => setCustomer(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <fieldset className={styles.field}>
            <legend className={styles.label}>
              <span className={styles.num}>02</span> Garment
            </legend>
            <div className={styles.segment}>
              {GARMENTS.map((g) => (
                <label key={g.value} className={cx(styles.option, garment === g.value && styles.optionOn)}>
                  <input
                    type="radio"
                    name="garment"
                    value={g.value}
                    checked={garment === g.value}
                    onChange={() => setGarment(g.value)}
                    className="sr-only"
                  />
                  <span className={styles.optName}>{g.value}</span>
                  <span className={styles.optNote}>{g.note}</span>
                </label>
              ))}
            </div>
            <p className={styles.hint}>Seven-point measurement set, in inches.</p>
          </fieldset>

          <div className={styles.field}>
            <label htmlFor="notes" className={styles.label}>
              <span className={styles.num}>03</span> Notes <i>optional</i>
            </label>
            <textarea
              id="notes"
              rows={3}
              className={styles.notes}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Style, fabric, delivery date…"
            />
            <div className={styles.chips} aria-label="Quick notes">
              {TAGS.map((tag) => {
                const on = hasTag(tag)
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={on}
                    className={cx(styles.tag, on && styles.tagOn)}
                    onClick={() => toggleTag(tag)}
                  >
                    {on ? (
                      <Check size={13} strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <Plus size={13} strokeWidth={2} aria-hidden="true" />
                    )}
                    {tag}
                  </button>
                )
              })}
            </div>
          </div>

          <div className={styles.actions}>
            <button type="submit" className={styles.start}>
              <Mic size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>Start fitting</span>
              <ArrowRight size={20} strokeWidth={1.75} aria-hidden="true" className={styles.startArrow} />
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
