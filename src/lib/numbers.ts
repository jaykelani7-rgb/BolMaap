/**
 * Deterministic Hinglish / English number reading for spoken measurements.
 * Handles digits ("36", "5.5", "5 1/4"), romanised Hindi ("chhattis"),
 * English ("thirty six") and tailoring fractions ("sawa", "saadhe", "paune").
 */

/** Canonical romanisation, index = value. Used for Hinglish read-back captions. */
const CANONICAL = [
  'shunya', 'ek', 'do', 'teen', 'chaar', 'paanch', 'chhe', 'saat', 'aath', 'nau', 'das',
  'gyaarah', 'baarah', 'terah', 'chaudah', 'pandrah', 'solah', 'satrah', 'athaarah', 'unnis', 'bees',
  'ikkis', 'baais', 'teis', 'chaubis', 'pachchis', 'chhabbis', 'sattais', 'atthais', 'untees', 'tees',
  'iktees', 'battis', 'taintis', 'chauntis', 'paintis', 'chhattis', 'saintis', 'adtis', 'unchaalis', 'chaalis',
  'iktaalis', 'bayaalis', 'taintaalis', 'chavaalis', 'paintaalis', 'chhiyaalis', 'saintaalis', 'adtaalis', 'unchaas', 'pachaas',
]

/** Additional spellings a person or a recogniser may produce. */
const VARIANTS: Record<number, string[]> = {
  3: ['tin'],
  4: ['char'],
  5: ['panch', 'paach', 'pach', 'paanc'],
  6: ['chhah', 'chhai', 'che', 'chheh', 'chah', 'chhay'],
  7: ['sat'],
  8: ['aat', 'ath'],
  10: ['dus'],
  11: ['gyarah', 'gyara', 'igyara'],
  12: ['barah', 'bara', 'baara'],
  13: ['tera'],
  14: ['chauda', 'chodah', 'choda'],
  15: ['pandra', 'pandhra'],
  16: ['sola'],
  17: ['satra'],
  18: ['atharah', 'athara', 'attharah'],
  19: ['unnees'],
  20: ['bis'],
  21: ['ikkees'],
  22: ['bais', 'baees'],
  23: ['teyis', 'tyees'],
  24: ['chaubees', 'chobis'],
  25: ['pachis', 'pachees'],
  26: ['chabbis', 'chhabbees'],
  27: ['sattaees', 'sataees'],
  28: ['athais', 'atthaees', 'athaees'],
  29: ['unatis', 'untis'],
  30: ['tis'],
  31: ['ikattis', 'iktis'],
  32: ['battees', 'batis'],
  33: ['taintees', 'tentis', 'tetis'],
  34: ['chautees', 'chontis', 'chautis', 'chauntees'],
  35: ['paintees', 'paitis', 'pentis'],
  36: ['chattis', 'chhattees', 'chhatis', 'chatees'],
  37: ['saintees', 'sentis'],
  38: ['artis', 'adtees', 'artees', 'aratis'],
  39: ['untaalis', 'unchalis', 'untalis'],
  40: ['chalis', 'chalees'],
  41: ['iktalis'],
  42: ['bayalis', 'biyalis'],
  43: ['tentalis'],
  44: ['chawalis', 'chauvalis'],
  45: ['paintalis', 'pentalis'],
  46: ['chhiyalis'],
  47: ['saintalis'],
  48: ['artalis', 'adtalis'],
  49: ['unchas'],
  50: ['pachas'],
}

const HINDI: Record<string, number> = {}
CANONICAL.forEach((word, value) => {
  if (value > 0) HINDI[word] = value
})
for (const [value, words] of Object.entries(VARIANTS)) {
  for (const w of words) HINDI[w] = Number(value)
}

const EN_UNITS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19,
}
const EN_TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50 }

/** Prefix modifiers: "sawa paanch" = 5¼, "saadhe paanch" = 5½, "paune chhe" = 5¾. */
const MODIFIERS: Record<string, number> = {
  sawa: 0.25, sava: 0.25, savva: 0.25, swa: 0.25,
  saadhe: 0.5, sadhe: 0.5, saade: 0.5, sade: 0.5, saadhey: 0.5, sadhey: 0.5,
  paune: -0.25, pone: -0.25, paun: -0.25, pauney: -0.25,
}

/** Standalone fractional words. */
const SPECIAL: Record<string, number> = { dedh: 1.5, derh: 1.5, dhai: 2.5, dhaai: 2.5, adhai: 2.5 }

/** Suffix phrases: "paanch aur aadha", "five and a half". */
const SUFFIXES: [string[], number][] = [
  [['and', 'a', 'half'], 0.5],
  [['and', 'half'], 0.5],
  [['aur', 'aadha'], 0.5],
  [['aur', 'adha'], 0.5],
  [['and', 'three', 'quarters'], 0.75],
  [['and', 'three', 'quarter'], 0.75],
  [['and', 'a', 'quarter'], 0.25],
  [['and', 'quarter'], 0.25],
]

const DIGIT_WORD: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
}

export interface NumberMatch {
  value: number
  /** Exclusive end index in the word list. */
  end: number
}

function fractionToken(word: string | undefined): number | null {
  if (!word || !/^\d+\/\d+$/.test(word)) return null
  const [n, d] = word.split('/').map(Number)
  return d > 0 && n < d ? n / d : null
}

function baseAt(words: string[], i: number): NumberMatch | null {
  const w = words[i]
  if (!w) return null

  if (/^\d+(\.\d+)?$/.test(w)) {
    let value = parseFloat(w)
    let end = i + 1
    const frac = fractionToken(words[end])
    if (frac !== null && Number.isInteger(value)) {
      value += frac
      end += 1
    }
    return { value, end }
  }
  const loneFraction = fractionToken(w)
  if (loneFraction !== null) return { value: loneFraction, end: i + 1 }
  if (w in SPECIAL) return { value: SPECIAL[w], end: i + 1 }
  if (w in HINDI) return { value: HINDI[w], end: i + 1 }
  if (w in EN_TENS) {
    const unit = EN_UNITS[words[i + 1] ?? '']
    if (unit && unit < 10) return { value: EN_TENS[w] + unit, end: i + 2 }
    return { value: EN_TENS[w], end: i + 1 }
  }
  if (w in EN_UNITS) return { value: EN_UNITS[w], end: i + 1 }
  return null
}

function withSuffix(words: string[], match: NumberMatch): NumberMatch {
  const { end } = match
  // "point five", "point 25", "point two five"
  if (words[end] === 'point' || words[end] === 'dot') {
    let digits = ''
    let j = end + 1
    while (j < words.length) {
      const w = words[j]
      if (/^\d+$/.test(w)) digits += w
      else if (w in DIGIT_WORD) digits += DIGIT_WORD[w]
      else break
      j += 1
    }
    if (digits && Number.isInteger(match.value)) {
      return { value: parseFloat(`${match.value}.${digits}`), end: j }
    }
  }
  for (const [phrase, add] of SUFFIXES) {
    if (phrase.every((p, k) => words[end + k] === p)) {
      return { value: match.value + add, end: end + phrase.length }
    }
  }
  // "5 and 1/2"
  if (words[end] === 'and' || words[end] === 'aur') {
    const frac = fractionToken(words[end + 1])
    if (frac !== null) return { value: match.value + frac, end: end + 2 }
  }
  return match
}

/** Reads a number phrase starting at index i, or returns null. */
export function parseNumberAt(words: string[], i: number): NumberMatch | null {
  const w = words[i]
  if (w && w in MODIFIERS) {
    const base = baseAt(words, i + 1)
    if (base) return withSuffix(words, { value: base.value + MODIFIERS[w], end: base.end })
    return null
  }
  const base = baseAt(words, i)
  return base ? withSuffix(words, base) : null
}

function quarterParts(value: number): { whole: number; quarter: number } | null {
  const q = Math.round(value * 4)
  if (Math.abs(q / 4 - value) > 0.001) return null
  return { whole: Math.floor(q / 4), quarter: q % 4 }
}

function trimDecimal(value: number): string {
  return String(Math.round(value * 1000) / 1000)
}

/** "sawa paanch", "saadhe paanch", "paune chhe", "chhattis". */
export function toHinglish(value: number): string {
  const parts = quarterParts(value)
  if (!parts || parts.whole > 50 || (parts.whole === 0 && parts.quarter !== 3)) return trimDecimal(value)
  const { whole, quarter } = parts
  if (quarter === 0) return CANONICAL[whole]
  if (quarter === 1) return `sawa ${CANONICAL[whole]}`
  if (quarter === 2) {
    if (whole === 1) return 'dedh'
    if (whole === 2) return 'dhaai'
    return `saadhe ${CANONICAL[whole]}`
  }
  return whole + 1 <= 50 ? `paune ${CANONICAL[whole + 1]}` : trimDecimal(value)
}

/** Hindi voice text. Hindi voices read digits natively, so only modifiers are words. */
export function toDeva(value: number): string {
  const parts = quarterParts(value)
  if (!parts) return trimDecimal(value)
  const { whole, quarter } = parts
  if (quarter === 0) return String(whole)
  if (quarter === 1) return `सवा ${whole}`
  if (quarter === 2) {
    if (whole === 1) return 'डेढ़'
    if (whole === 2) return 'ढाई'
    return `साढ़े ${whole}`
  }
  return `पौने ${whole + 1}`
}

/** English voice text. */
export function toEnglish(value: number): string {
  const parts = quarterParts(value)
  if (!parts) return trimDecimal(value)
  const { whole, quarter } = parts
  const suffix = ['', ' and a quarter', ' and a half', ' and three quarters'][quarter]
  if (whole === 0) return ['zero', 'a quarter', 'half', 'three quarters'][quarter]
  return `${whole}${suffix}`
}
