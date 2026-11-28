export interface FractionParts {
  whole: string
  num?: number
  den?: number
}

const UNICODE_FRACTIONS: Record<string, string> = {
  '1/8': '⅛',
  '1/4': '¼',
  '3/8': '⅜',
  '1/2': '½',
  '5/8': '⅝',
  '3/4': '¾',
  '7/8': '⅞',
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

/** Splits a value into whole + eighth fraction for typesetting. Falls back to decimals. */
export function fractionParts(value: number): FractionParts {
  const eighths = Math.round(value * 8)
  if (Math.abs(eighths / 8 - value) > 0.001) {
    return { whole: String(Math.round(value * 100) / 100) }
  }
  const whole = Math.floor(eighths / 8)
  const rem = eighths % 8
  if (rem === 0) return { whole: String(whole) }
  const g = gcd(rem, 8)
  return { whole: whole === 0 ? '' : String(whole), num: rem / g, den: 8 / g }
}

/** Plain-text inch value such as 5¼″, for summaries and accessible labels. */
export function formatInches(value: number | null, withMark = true): string {
  if (value === null) return '—'
  const p = fractionParts(value)
  const frac = p.num ? UNICODE_FRACTIONS[`${p.num}/${p.den}`] ?? `${p.num}/${p.den}` : ''
  return `${p.whole}${frac}${withMark ? '″' : ''}`
}

export function toCentimetres(value: number): number {
  return Math.round(value * 2.54 * 2) / 2
}

export function orderLabel(n: number): string {
  return `BM-${String(n).padStart(4, '0')}`
}

const dayMs = 24 * 60 * 60 * 1000

export function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function isToday(ts: number, now = Date.now()): boolean {
  return startOfDay(ts) === startOfDay(now)
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

export function formatDay(ts: number, now = Date.now()): string {
  const diff = Math.round((startOfDay(now) - startOfDay(ts)) / dayMs)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return new Date(ts).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
}

export function formatLongDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export function formatShortDate(ts: number): string {
  return new Date(ts)
    .toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })
    .replace(',', '')
}
