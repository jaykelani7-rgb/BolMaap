/**
 * The blouse measurement set. Aliases are normalised (lower-case, no punctuation)
 * and may be multi-word. Ranges are typical adult blouse values in inches and are
 * only used as hints — never to guess a field.
 */
export const FIELD_KEYS = ['bust', 'waist', 'hip', 'shoulder', 'sleeve', 'length', 'armhole'] as const

export type FieldKey = (typeof FIELD_KEYS)[number]

export type Measurements = Record<FieldKey, number | null>

export interface FieldDef {
  key: FieldKey
  index: string
  label: string
  /** Compact label for tight grid cells on phones. */
  compact: string
  short: string
  /** How the tailor commonly says it. Shown as a quiet annotation. */
  vernacular: string
  /** Spoken name in Hinglish read-back captions. */
  hinglish: string
  /** Spoken name for a Hindi (Devanagari) voice. */
  deva: string
  aliases: string[]
  range: [number, number]
}

export const FIELDS: FieldDef[] = [
  {
    key: 'bust',
    index: '01',
    label: 'Bust',
    compact: 'Bust',
    short: 'B',
    vernacular: 'chhati',
    hinglish: 'Bust',
    deva: 'बस्ट',
    aliases: ['bust', 'burst', 'chest', 'chhati', 'chati', 'chaati', 'chhaati', 'seena', 'sina'],
    range: [28, 48],
  },
  {
    key: 'waist',
    index: '02',
    label: 'Waist',
    compact: 'Waist',
    short: 'W',
    vernacular: 'kamar',
    hinglish: 'kamar',
    deva: 'कमर',
    aliases: ['waist', 'waste', 'kamar', 'kammar', 'kamr'],
    range: [22, 44],
  },
  {
    key: 'hip',
    index: '03',
    label: 'Hip',
    compact: 'Hip',
    short: 'H',
    vernacular: 'kulha',
    hinglish: 'hip',
    deva: 'हिप',
    aliases: ['hip', 'hips', 'kulha', 'kulhe', 'seat'],
    range: [30, 54],
  },
  {
    key: 'shoulder',
    index: '04',
    label: 'Shoulder',
    compact: 'Shoulder',
    short: 'Sh',
    vernacular: 'kandha',
    hinglish: 'shoulder',
    deva: 'शोल्डर',
    aliases: ['shoulder', 'shoulders', 'kandha', 'kandhe', 'kaandha', 'kaandhe'],
    range: [12, 18],
  },
  {
    key: 'sleeve',
    index: '05',
    label: 'Sleeve',
    compact: 'Sleeve',
    short: 'Sl',
    vernacular: 'baanh',
    hinglish: 'sleeve',
    deva: 'स्लीव',
    aliases: ['sleeve', 'sleeves', 'slive', 'baanh', 'banh', 'baah', 'bahi', 'baahi', 'aasteen', 'asteen', 'aastin'],
    range: [3, 24],
  },
  {
    key: 'length',
    index: '06',
    label: 'Blouse length',
    compact: 'Length',
    short: 'L',
    vernacular: 'lambai',
    hinglish: 'lambai',
    deva: 'लंबाई',
    aliases: ['blouse length', 'length', 'lenth', 'lambai', 'lambaai', 'lambaee'],
    range: [12, 20],
  },
  {
    key: 'armhole',
    index: '07',
    label: 'Armhole',
    compact: 'Armhole',
    short: 'Ah',
    vernacular: 'bagal',
    hinglish: 'armhole',
    deva: 'आर्महोल',
    aliases: ['armhole', 'armholes', 'arm hole', 'bagal', 'baghal'],
    range: [12, 22],
  },
]

export const FIELD_MAP: Record<FieldKey, FieldDef> = Object.fromEntries(FIELDS.map((f) => [f.key, f])) as Record<
  FieldKey,
  FieldDef
>

export function emptyMeasurements(): Measurements {
  return { bust: null, waist: null, hip: null, shoulder: null, sleeve: null, length: null, armhole: null }
}

export function countRecorded(m: Measurements): number {
  return FIELD_KEYS.filter((k) => m[k] !== null).length
}

export function isWithinRange(field: FieldKey, value: number): boolean {
  const [min, max] = FIELD_MAP[field].range
  return value >= min && value <= max
}
