import { ArrowUpRight, Check, ChevronRight, Mic, RotateCcw } from 'lucide-react'
import { Wordmark } from '@/components/Brand'
import { TapeRule, TapeStrip } from '@/components/Tape'
import { countRecorded, FIELDS } from '@/lib/fields'
import { formatDay, formatInches, formatTime, isToday, orderLabel } from '@/lib/format'
import { GARMENTS, nextOrderNumber, sortByRecent, type Order } from '@/lib/orders'
import { cx } from '@/lib/palette'
import styles from './Home.module.css'

interface Props {
  orders: Order[]
  onNewFitting: () => void
  onOpenOrder: (id: string) => void
  onReset: () => void
}

const pad = (n: number) => String(n).padStart(2, '0')

function summaryLine(order: Order): string {
  const parts = FIELDS.filter((f) => order.measurements[f.key] !== null)
    .slice(0, 3)
    .map((f) => `${f.short} ${formatInches(order.measurements[f.key], false)}`)
  return parts.join(' · ')
}

function groupByDay(orders: Order[], now: number) {
  const groups: { label: string; orders: Order[] }[] = []
  for (const order of orders) {
    const day = formatDay(order.updatedAt, now)
    const label = day === 'Today' || day === 'Yesterday' ? day : 'Earlier'
    const group = groups.find((g) => g.label === label)
    if (group) group.orders.push(order)
    else groups.push({ label, orders: [order] })
  }
  return groups
}

function OrderRow({ order, onOpen }: { order: Order; onOpen: () => void }) {
  const recorded = countRecorded(order.measurements)
  const day = formatDay(order.updatedAt)
  return (
    <button type="button" className={styles.row} onClick={onOpen}>
      <span className={styles.rowNo}>
        <span>{String(order.number).padStart(4, '0')}</span>
        <time>
          {day === 'Today' || day === 'Yesterday'
            ? formatTime(order.updatedAt)
            : new Date(order.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
        </time>
      </span>
      <span className={styles.rowMain}>
        <span className={styles.rowName}>{order.customer}</span>
        <span className={styles.rowMeta}>
          <span>{order.garment}</span>
          <span className={styles.rowFigures}>{summaryLine(order)}</span>
        </span>
      </span>
      <span className={styles.rowEnd}>
        {order.status === 'confirmed' ? (
          <span className={styles.confirmed} title="Confirmed">
            <Check size={12} strokeWidth={2.5} aria-hidden="true" />
            <span className={styles.statusText}>Confirmed</span>
          </span>
        ) : (
          <span className={styles.draft}>
            <span className={styles.draftDot} aria-hidden="true" />
            Draft {recorded}/7
          </span>
        )}
        <ChevronRight size={18} strokeWidth={1.5} className={styles.chev} aria-hidden="true" />
      </span>
    </button>
  )
}

export function Home({ orders, onNewFitting, onOpenOrder, onReset }: Props) {
  const now = Date.now()
  const sorted = sortByRecent(orders)
  const todayCount = orders.filter((o) => isToday(o.createdAt, now)).length
  const confirmed = orders.filter((o) => o.status === 'confirmed')
  const drafts = orders.filter((o) => o.status === 'draft')
  const next = nextOrderNumber(orders)
  const groups = groupByDay(sorted, now)
  const recordedTotal = orders.reduce((sum, o) => sum + countRecorded(o.measurements), 0)
  const correctionTotal = orders.reduce((sum, o) => sum + o.corrections.length, 0)
  const readBackShare = confirmed.length
    ? Math.round((confirmed.filter((o) => o.readBack).length / confirmed.length) * 100)
    : 0
  const date = new Date(now)

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Wordmark />
        <p className={styles.date}>
          <span>{date.toLocaleDateString('en-IN', { weekday: 'long' })}</span>
          <span>{date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        </p>
      </header>

      <div className={styles.layout}>
        <section className={styles.lead}>
          <p className={styles.kicker}>
            Sujata Tailors <span aria-hidden="true">/</span> Sadashiv Peth, Pune
          </p>
          <h1 className={styles.title}>
            Your <em>workbench.</em>
          </h1>
          <p className={styles.intro}>
            Hands stay on the tape. Speak each measurement — BolMaap writes it into the ledger and reads it back to
            you.
          </p>

          <button type="button" className={styles.newFitting} onClick={onNewFitting}>
            <svg className={styles.nfDraft} viewBox="0 0 200 160" aria-hidden="true">
              <path d="M10 150 C80 150 128 110 142 6" />
              <path d="M60 150 C120 146 166 104 186 30" strokeDasharray="4 4" />
              <circle cx="142" cy="6" r="3" />
              <path d="M142 -6 V18 M130 6 H154" />
            </svg>
            <span className={styles.nfHead}>
              <span className={styles.nfKicker}>Next order · {orderLabel(next)}</span>
              <span className={styles.nfGo} aria-hidden="true">
                <ArrowUpRight size={24} strokeWidth={1.75} />
              </span>
            </span>
            <span className={styles.nfTitle}>New fitting</span>
            <span className={styles.nfSub}>
              <Mic size={16} strokeWidth={1.75} aria-hidden="true" />
              Start the order, then just speak.
            </span>
            <TapeStrip className={styles.nfTape} count={32} />
          </button>

          <dl className={styles.stats}>
            <div className={styles.stat}>
              <dt>Fittings today</dt>
              <dd>{pad(todayCount)}</dd>
            </div>
            <div className={styles.stat}>
              <dt>Saved orders</dt>
              <dd>{pad(confirmed.length)}</dd>
            </div>
            <div className={styles.stat}>
              <dt>Open drafts</dt>
              <dd className={cx(drafts.length > 0 && styles.statFlag)}>{pad(drafts.length)}</dd>
            </div>
          </dl>
        </section>

        <section className={styles.ledger} aria-labelledby="ledger-title">
          <header className={styles.ledgerHead}>
            <h2 id="ledger-title">Recent orders</h2>
            <span>{orders.length} in ledger</span>
          </header>

          {groups.length === 0 && (
            <p className={styles.empty}>The ledger is empty. Start the first fitting of the day.</p>
          )}

          {groups.map((group) => (
            <div key={group.label} className={styles.group}>
              <h3 className={styles.day}>
                <span>{group.label}</span>
                <span className={styles.dayCount}>{pad(group.orders.length)}</span>
              </h3>
              <ol className={styles.rows}>
                {group.orders.map((order) => (
                  <li key={order.id}>
                    <OrderRow order={order} onOpen={() => onOpenOrder(order.id)} />
                  </li>
                ))}
              </ol>
            </div>
          ))}

          <aside className={styles.summary} aria-labelledby="summary-title">
            <TapeRule />
            <h3 id="summary-title" className={styles.summaryTitle}>
              Ledger summary
            </h3>
            <dl className={styles.summaryGrid}>
              {GARMENTS.map((g) => (
                <div key={g.value} className={styles.summaryRow}>
                  <dt>{g.value}</dt>
                  <span className={styles.leader} aria-hidden="true" />
                  <dd>{pad(orders.filter((o) => o.garment === g.value).length)}</dd>
                </div>
              ))}
              <div className={styles.summaryRow}>
                <dt>Measurements recorded</dt>
                <span className={styles.leader} aria-hidden="true" />
                <dd>{recordedTotal}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>Voice corrections caught</dt>
                <span className={styles.leader} aria-hidden="true" />
                <dd>{pad(correctionTotal)}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>Read back before saving</dt>
                <span className={styles.leader} aria-hidden="true" />
                <dd>{readBackShare}%</dd>
              </div>
            </dl>
          </aside>
        </section>
      </div>

      <footer className={styles.footer}>
        <p>Ledger kept on this device. No account, no cloud, no keys.</p>
        <button type="button" onClick={onReset}>
          <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
          Reset sample ledger
        </button>
      </footer>
    </div>
  )
}
