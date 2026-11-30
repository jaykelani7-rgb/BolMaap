import { FIELDS, type FieldKey } from './fields'
import { parseNumberAt } from './numbers'

/**
 * Deterministic transcript parser. It never guesses: a value spoken without a
 * measurement name is reported as an orphan so the UI can ask for clarification.
 */

export type TokenKind = 'field' | 'number' | 'name' | 'garment' | 'command' | 'plain' | 'space'

export interface Segment {
  text: string
  kind: TokenKind
}

export type Intent = 'confirm' | 'readBack' | 'skip' | 'back' | 'repeat' | 'accept' | 'reject' | null

export interface ParsedUtterance {
  updates: { field: FieldKey; value: number }[]
  /** Values heard without any measurement name. */
  orphans: number[]
  /** Measurement names heard without a value. */
  bareFields: FieldKey[]
  customer: string | null
  garment: string | null
  /** Free-form order note, detected from delivery/style language. */
  note: string | null
  intent: Intent
  segments: Segment[]
}

interface FlatWord {
  w: string
  orig: number
  /** True when the original word ended a clause (",", ".", "?"). */
  boundary: boolean
}

const GARMENTS: Record<string, string> = {
  blouse: 'Blouse',
  blaouse: 'Blouse',
  blouz: 'Blouse',
  choli: 'Choli',
  kurti: 'Kurti',
  kurta: 'Kurti',
}

const POSSESSIVE = new Set(['ka', 'ki', 'ke'])

/** Words allowed between a field name and its value: "bust ka chhattis". */
const CONNECTORS = new Set(['ka', 'ki', 'ke', 'ko', 'hai', 'is', 'mein', 'me', 'equals', 'ab', 'abhi', 'toh', 'to'])

const UNITS = new Set(['inch', 'inches', 'inchi', 'ench', 'in'])

/** Verb endings like "kar do" — checked before numbers so "do" is not read as 2. */
const FILLER_PHRASES: string[][] = [
  ['kar', 'dijiye'],
  ['kar', 'dena'],
  ['kar', 'do'],
  ['kar', 'de'],
  ['kar', 'dijie'],
  ['kardo'],
  ['karo'],
  ['kr', 'do'],
]

const COMMANDS: [string[], Exclude<Intent, null>][] = [
  [['padh', 'ke', 'sunao'], 'readBack'],
  [['padhke', 'sunao'], 'readBack'],
  [['read', 'back'], 'readBack'],
  [['phir', 'se', 'bolo'], 'readBack'],
  [['sunao'], 'readBack'],
  [['dohrao'], 'readBack'],
  [['repeat'], 'repeat'],
  [['again'], 'repeat'],
  [['dobara'], 'repeat'],
  [['phir', 'bolo'], 'repeat'],
  [['skip'], 'skip'],
  [['chhod'], 'skip'],
  [['chhod', 'do'], 'skip'],
  [['back'], 'back'],
  [['galat'], 'back'],
  [['wapas'], 'back'],
  [['pichla'], 'back'],
  [['yes'], 'accept'],
  [['haan'], 'accept'],
  [['han'], 'accept'],
  [['no'], 'reject'],
  [['nahi'], 'reject'],
  [['nahin'], 'reject'],
  [['theek', 'hai'], 'confirm'],
  [['thik', 'hai'], 'confirm'],
  [['sahi', 'hai'], 'confirm'],
  [['save'], 'confirm'],
  [['confirm'], 'confirm'],
  [['pakka'], 'confirm'],
]

const FIELD_PHRASES: { words: string[]; field: FieldKey }[] = FIELDS.flatMap((f) =>
  f.aliases.map((alias) => ({ words: alias.split(' '), field: f.key })),
).sort((a, b) => b.words.length - a.words.length)

/**
 * Spoken order details are not measurement input. Keep this intentionally
 * conservative: clear delivery/date/note language routes the whole utterance
 * to notes before number parsing, so dates like "ek tarik" cannot become 1 in.
 */
function isOrderNote(words: string[]): boolean {
  const text = ` ${words.join(' ')} `
  return [
    /\b(note|remark|comment|description|describe|details|instructions|style)\b/,
    /\b(ready|delivery|deliver|deadline|due date|pickup|pick up|wedding|shaadi|function|occasion|trial|fabric|design|colour|color|lining|padded|hooks?)\b/,
    /\b(silk|cotton|satin|velvet|georgette|chiffon|brocade|linen|denim|rayon|crepe|organza|net|lace)\b/,
    /\b(red|maroon|blue|navy|green|yellow|mustard|pink|purple|black|white|cream|ivory|gold|golden|silver|beige|brown|teal)\b/,
    /\b(neck|neckline|collar|backless|side slit|open back|boat neck|v neck|round neck|sweetheart|deep back)\b/,
    /\b(buttons?|border|contrast|embroidery|embroidered|applique|printed|print|plain|zari|mirror work|sequins?|beads?|tassels?|latkan|dori|piping|frill|pleat|princess cut|puff sleeve|elbow sleeve|short sleeve|full sleeve|three quarter sleeve)\b/,
    /\b(tarik|tareek|tarikh|tareekh|date)\b/,
    /\b(yaad rakhna|yaad rakh|likh lo|likh lena|note kar|note karo|ready rehna|ready rahna|ready hona)\b/,
    /\b(finish by|ready by|deliver by|due by)\b/,
  ].some((pattern) => pattern.test(text))
}

function normaliseWord(raw: string): string[] {
  let s = raw.toLowerCase()
  s = s
    .replace(/¼/g, ' 1/4')
    .replace(/½/g, ' 1/2')
    .replace(/¾/g, ' 3/4')
    .replace(/⅛/g, ' 1/8')
    .replace(/⅜/g, ' 3/8')
    .replace(/⅝/g, ' 5/8')
    .replace(/⅞/g, ' 7/8')
  s = s.replace(/[″"“”'‘’`]/g, '').replace(/-/g, ' ')
  s = s.replace(/[^a-z0-9./\s]/g, ' ')
  s = s.replace(/(^|[^\d])\.|\.(?!\d)/g, '$1 ')
  return s.split(/\s+/).filter(Boolean)
}

function matchPhrase(flat: FlatWord[], i: number, phrase: string[]): boolean {
  return phrase.every((p, k) => flat[i + k]?.w === p)
}

function titleCase(words: string[]): string {
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}

export function parseUtterance(text: string): ParsedUtterance {
  const parts = text.split(/(\s+)/)
  const kinds: TokenKind[] = parts.map((p) => (p.trim() === '' ? 'space' : 'plain'))

  const flat: FlatWord[] = []
  parts.forEach((part, orig) => {
    if (kinds[orig] === 'space') return
    const words = normaliseWord(part)
    const boundary = /[,.;!?।]$/.test(part)
    words.forEach((w, idx) => flat.push({ w, orig, boundary: boundary && idx === words.length - 1 }))
  })

  const mark = (from: number, to: number, kind: TokenKind) => {
    for (let k = from; k < to; k++) {
      const orig = flat[k].orig
      if (kinds[orig] === 'plain' || kind === 'field' || kind === 'number') kinds[orig] = kind
    }
  }

  const matchField = (i: number) => FIELD_PHRASES.find((p) => matchPhrase(flat, i, p.words)) ?? null

  const numberAfter = (i: number) => {
    let j = i
    while (j < flat.length && CONNECTORS.has(flat[j].w)) j++
    return parseNumberAt(
      flat.map((f) => f.w),
      j,
    )
  }

  const words = flat.map((f) => f.w)
  const noteMode = isOrderNote(words)
  const updates = new Map<FieldKey, number>()
  const orphans: number[] = []
  const bareFields: FieldKey[] = []
  let customer: string | null = null
  let garment: string | null = null
  let intent: Intent = null
  let pendingField: FieldKey | null = null
  let pendingNumber: number | null = null
  let clauseStart = 0

  let i = 0
  while (i < flat.length) {
    // Still recognize the customer's name/garment, but do not interpret any
    // words in a note-like sentence as a command, measurement, or number.
    if (noteMode) {
      const garmentName = GARMENTS[flat[i].w]
      if (garmentName) {
        mark(i, i + 1, 'garment')
        garment = garmentName
        if (i >= 2 && POSSESSIVE.has(flat[i - 1].w) && !customer) {
          const nameWords = flat.slice(Math.max(clauseStart, i - 4), i - 1).map((f) => f.w)
          if (nameWords.length && nameWords.every((w) => /^[a-z]+$/.test(w))) {
            customer = titleCase(nameWords)
            mark(Math.max(clauseStart, i - 4), i - 1, 'name')
          }
        }
      }
      if (flat[i].boundary) clauseStart = i + 1
      i += 1
      continue
    }

    const fieldMatch = matchField(i)
    if (fieldMatch) {
      const end = i + fieldMatch.words.length
      mark(i, end, 'field')
      if (pendingField) bareFields.push(pendingField)
      pendingField = null
      if (pendingNumber !== null) {
        // "chhattis bust" — only pair backwards if no value follows the name.
        if (numberAfter(end)) {
          orphans.push(pendingNumber)
          pendingField = fieldMatch.field
        } else {
          updates.set(fieldMatch.field, pendingNumber)
        }
        pendingNumber = null
      } else {
        pendingField = fieldMatch.field
      }
      i = end
      continue
    }

    const garmentName = GARMENTS[flat[i].w]
    if (garmentName) {
      mark(i, i + 1, 'garment')
      garment = garmentName
      // "Asha tai ka blouse" — the name is everything in this clause before "ka".
      if (i >= 2 && POSSESSIVE.has(flat[i - 1].w) && !customer) {
        const nameWords = flat.slice(Math.max(clauseStart, i - 4), i - 1).map((f) => f.w)
        if (nameWords.length && nameWords.every((w) => /^[a-z]+$/.test(w))) {
          customer = titleCase(nameWords)
          mark(Math.max(clauseStart, i - 4), i - 1, 'name')
        }
      }
      i += 1
      if (flat[i - 1].boundary) clauseStart = i
      continue
    }

    const filler = FILLER_PHRASES.find((p) => matchPhrase(flat, i, p))
    if (filler) {
      i += filler.length
      if (flat[i - 1].boundary) clauseStart = i
      continue
    }

    const command = COMMANDS.find(([p]) => matchPhrase(flat, i, p))
    if (command) {
      mark(i, i + command[0].length, 'command')
      intent = intent ?? command[1]
      i += command[0].length
      if (flat[i - 1].boundary) clauseStart = i
      continue
    }

    const num = parseNumberAt(words, i)
    if (num && num.value > 0 && num.value <= 60) {
      mark(i, num.end, 'number')
      if (pendingField) {
        updates.set(pendingField, num.value)
        pendingField = null
      } else {
        if (pendingNumber !== null) orphans.push(pendingNumber)
        pendingNumber = num.value
      }
      i = num.end
      if (UNITS.has(flat[i]?.w ?? '')) {
        mark(i, i + 1, 'number')
        i += 1
      }
      if (flat[i - 1].boundary) clauseStart = i
      continue
    }

    if (flat[i].boundary) clauseStart = i + 1
    i += 1
  }

  if (pendingField) bareFields.push(pendingField)
  if (pendingNumber !== null) orphans.push(pendingNumber)

  const segments: Segment[] = parts.filter((p) => p !== '').map((text) => ({ text, kind: 'plain' as TokenKind }))
  let s = 0
  parts.forEach((p, idx) => {
    if (p === '') return
    segments[s].kind = kinds[idx]
    s += 1
  })

  return {
    updates: [...updates.entries()].map(([field, value]) => ({ field, value })),
    orphans,
    bareFields: bareFields.filter((f) => !updates.has(f)),
    customer,
    garment,
    note: noteMode ? text.trim() : null,
    intent: updates.size || noteMode ? null : intent,
    segments,
  }
}
