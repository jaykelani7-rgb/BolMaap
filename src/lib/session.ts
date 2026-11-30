import { FIELD_KEYS, FIELD_MAP, isWithinRange, type FieldKey, type Measurements } from './fields'
import { toDeva, toEnglish, toHinglish } from './numbers'
import type { Correction } from './orders'
import { parseUtterance, type Segment } from './parser'

/**
 * Pure fitting-session logic: applies parsed utterances to measurements,
 * records corrections, manages clarification, and scripts BolMaap's replies.
 */

export type InputSource = 'demo' | 'live' | 'typed' | 'undo'

export type ChangeKind = 'new' | 'corrected' | 'same' | 'cleared'

export interface Change {
  field: FieldKey
  from: number | null
  to: number | null
  kind: ChangeKind
}

/** One line of BolMaap's spoken reply, in three renditions. */
export interface ReadItem {
  field: FieldKey | null
  /** Hinglish caption shown on screen. */
  text: string
  /** For a Hindi voice. */
  hi: string
  /** For an English voice. */
  en: string
}

export type Outcome = 'updated' | 'clarify' | 'needValue' | 'confirm' | 'readBack' | 'nothing' | 'skip' | 'jump' | 'repeat' | 'checkValue' | 'rejected' | 'noteAdded'

export interface Exchange {
  id: number
  transcript: string
  source: InputSource
  segments: Segment[]
  changes: Change[]
  outcome: Outcome
  reply: ReadItem[]
  at: number
}

export interface Pending {
  value: number
  transcript: string
}

export interface HeldValue {
  field: FieldKey
  value: number
  reason: 'range' | 'jump'
  previous: number | null
  transcript: string
}

interface Snapshot {
  measurements: Measurements
  corrections: Correction[]
  notes: string
  pending: Pending | null
  guided: GuidedProgress | null
  held: HeldValue | null
}

interface UndoSnapshot {
  measurements: Measurements
  corrections: Correction[]
  notes: string
  guided: GuidedProgress | null
  held: HeldValue | null
}

export interface GuidedProgress {
  index: number
  skipped: FieldKey[]
  done: boolean
}

export interface SessionState {
  measurements: Measurements
  corrections: Correction[]
  notes: string
  exchange: Exchange | null
  /** State before the last exchange, so an edited transcript can be re-applied cleanly. */
  beforeExchange: Snapshot | null
  /** Measurement state before the most recent actual change. */
  undoSnapshot: UndoSnapshot | null
  guided: GuidedProgress | null
  held: HeldValue | null
  pending: Pending | null
  detectedCustomer: string | null
  /** Fields touched by the latest change; key retriggers highlight animation. */
  flash: { fields: FieldKey[]; key: number }
  /** The latest spoken reply, including guided prompts triggered by taps. */
  reply: ReadItem[]
}

export interface SessionContext {
  customer: string
  garment: string
  previous?: Measurements | null
}

let sequence = 0
const nextKey = () => ++sequence

export function createSession(measurements: Measurements, corrections: Correction[] = [], notes = ''): SessionState {
  return {
    measurements: { ...measurements },
    corrections: [...corrections],
    notes,
    exchange: null,
    beforeExchange: null,
    undoSnapshot: null,
    guided: null,
    held: null,
    pending: null,
    detectedCustomer: null,
    flash: { fields: [], key: 0 },
    reply: [],
  }
}

function applyValues(
  measurements: Measurements,
  corrections: Correction[],
  updates: { field: FieldKey; value: number | null }[],
  now: number,
) {
  const next = { ...measurements }
  const log = [...corrections]
  const changes: Change[] = []
  for (const { field, value } of updates) {
    const from = next[field]
    let kind: ChangeKind
    if (value === null) kind = 'cleared'
    else if (from === value) kind = 'same'
    else if (from === null) kind = 'new'
    else kind = 'corrected'
    if (kind === 'corrected' && from !== null && value !== null) log.push({ field, from, to: value, at: now })
    next[field] = value
    changes.push({ field, from, to: value, kind })
  }
  return { measurements: next, corrections: log, changes }
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function readItemForChange(change: Change): ReadItem {
  const f = FIELD_MAP[change.field]
  const v = change.to
  if (v === null) {
    return { field: f.key, text: `${capitalise(f.hinglish)} hata diya`, hi: `${f.deva} हटा दिया`, en: `${f.label} cleared` }
  }
  if (change.kind === 'corrected') {
    return {
      field: f.key,
      text: `${capitalise(f.hinglish)} ab ${toHinglish(v)}`,
      hi: `${f.deva} अब ${toDeva(v)}`,
      en: `${f.label} changed to ${toEnglish(v)}`,
    }
  }
  if (change.kind === 'same') {
    return {
      field: f.key,
      text: `${capitalise(f.hinglish)} pehle se ${toHinglish(v)}`,
      hi: `${f.deva} पहले से ${toDeva(v)}`,
      en: `${f.label} is already ${toEnglish(v)}`,
    }
  }
  return {
    field: f.key,
    text: `${capitalise(f.hinglish)} ${toHinglish(v)}`,
    hi: `${f.deva} ${toDeva(v)}`,
    en: `${f.label}, ${toEnglish(v)}`,
  }
}

function line(text: string, hi: string, en: string): ReadItem {
  return { field: null, text, hi, en }
}

function hindiGarmentName(garment: string): string {
  const names: Record<string, string> = {
    blouse: 'ब्लाउज़',
    choli: 'चोली',
    kurti: 'कुर्ती',
  }
  return names[garment.trim().toLowerCase()] ?? garment
}

/** Full read-back of the order, field by field, including what is still missing. */
export function fullReadBack(measurements: Measurements, ctx: SessionContext): ReadItem[] {
  const items: ReadItem[] = []
  const who = ctx.customer.trim() || 'Naya customer'
  const whoHi = ctx.customer.trim() || 'नया ग्राहक'
  items.push(line(`${who}, ${ctx.garment.toLowerCase()}`, `${whoHi}, ${hindiGarmentName(ctx.garment)}`, `${who}, ${ctx.garment}`))
  const missing: FieldKey[] = []
  for (const key of FIELD_KEYS) {
    const value = measurements[key]
    if (value === null) missing.push(key)
    else items.push(readItemForChange({ field: key, from: value, to: value, kind: 'new' }))
  }
  if (missing.length === FIELD_KEYS.length) {
    items.push(line('Abhi koi naap nahi hai', 'अभी कोई नाप नहीं है', 'No measurements yet'))
  } else if (missing.length) {
    const names = missing.map((k) => FIELD_MAP[k])
    items.push(
      line(
        `${capitalise(names.map((f) => f.hinglish).join(', '))} baaki hai`,
        `${names.map((f) => f.deva).join(', ')} बाकी है`,
        `${names.map((f) => f.label).join(', ')} not recorded yet`,
      ),
    )
  }
  return items
}

function clarifyLine(value: number): ReadItem {
  return line(
    `${capitalise(toHinglish(value))} inch — kaunsa naap?`,
    `${toDeva(value)} इंच — कौन सा नाप?`,
    `${toEnglish(value)} inches. Which measurement?`,
  )
}

function snapshot(state: SessionState): Snapshot {
  return {
    measurements: { ...state.measurements },
    corrections: [...state.corrections],
    notes: state.notes,
    pending: state.pending ? { ...state.pending } : null,
    guided: state.guided ? { ...state.guided, skipped: [...state.guided.skipped] } : null,
    held: state.held ? { ...state.held } : null,
  }
}

function undoSnapshot(state: SessionState): UndoSnapshot {
  return {
    measurements: { ...state.measurements },
    corrections: [...state.corrections],
    notes: state.notes,
    guided: state.guided ? { ...state.guided, skipped: [...state.guided.skipped] } : null,
    held: state.held ? { ...state.held } : null,
  }
}

function readItemForUndo(change: Change): ReadItem {
  const field = FIELD_MAP[change.field]
  if (change.to === null) {
    return {
      field: field.key,
      text: `${capitalise(field.hinglish)} hata diya`,
      hi: `${field.deva} हटा दिया`,
      en: `${field.label} cleared`,
    }
  }
  if (change.from === null) {
    return {
      field: field.key,
      text: `${capitalise(field.hinglish)} wapas ${toHinglish(change.to)}`,
      hi: `${field.deva} वापस ${toDeva(change.to)}`,
      en: `${field.label} restored to ${toEnglish(change.to)}`,
    }
  }
  return {
    field: field.key,
    text: `${capitalise(field.hinglish)} pehle wale naap par ${toHinglish(change.to)}`,
    hi: `${field.deva} पुरानी नाप पर ${toDeva(change.to)}`,
    en: `${field.label} restored to ${toEnglish(change.to)}`,
  }
}

export function undoLastChange(state: SessionState, now = Date.now()): SessionState | null {
  const before = state.undoSnapshot
  if (!before) return null

  const changes: Change[] = FIELD_KEYS.flatMap((field) => {
    const from = state.measurements[field]
    const to = before.measurements[field]
    if (from === to) return []
    return [{ field, from, to, kind: to === null ? 'cleared' : from === null ? 'new' : 'corrected' }]
  })
  const notesChanged = state.notes !== before.notes
  if (!changes.length && !notesChanged) return null

  const reply = [
    notesChanged && !changes.length
      ? line('Pichla note hata diya', 'पिछला नोट हटा दिया।', 'Last note undone.')
      : line('Pichla badlav wapas kar diya', 'पिछला बदलाव वापस कर दिया।', 'Last change undone.'),
    ...changes.map(readItemForUndo),
  ]
  return {
    ...state,
    measurements: { ...before.measurements },
    corrections: [...before.corrections],
    notes: before.notes,
    guided: before.guided ? { ...before.guided, skipped: [...before.guided.skipped] } : null,
    held: before.held ? { ...before.held } : null,
    beforeExchange: null,
    undoSnapshot: null,
    exchange: {
      id: nextKey(),
      transcript: 'Undo last change',
      source: 'undo',
      segments: [{ text: 'Undo last change', kind: 'command' }],
      changes,
      outcome: 'updated',
      reply,
      at: now,
    },
    flash: { fields: changes.map((change) => change.field), key: nextKey() },
    reply,
  }
}

function guidedAsk(field: FieldKey, prefix: 'first' | 'next' | 'again' = 'next'): ReadItem {
  const f = FIELD_MAP[field]
  if (prefix === 'again') {
    return line(`${capitalise(f.hinglish)} phir se boliye`, `${f.deva} फिर से बोलिए`, `Say the ${f.label} again.`)
  }
  if (prefix === 'first') {
    return line(`Pehla — ${f.hinglish}`, `पहला — ${f.deva}`, `First, ${f.label}.`)
  }
  return line(`${capitalise(f.hinglish)} boliye`, `${f.deva} बोलिए`, `Now the ${f.label}.`)
}

function guidedDone(guided: GuidedProgress, measurements: Measurements): ReadItem[] {
  const items = [line('Fit pass poora', 'फिट पास पूरा', 'Fit pass complete.')]
  const skipped = guided.skipped.filter((field) => measurements[field] === null)
  if (skipped.length) {
    const hindi = skipped.map((field) => FIELD_MAP[field].deva).join(', ')
    const english = skipped.map((field) => FIELD_MAP[field].label).join(', ')
    const hinglish = skipped.map((field) => FIELD_MAP[field].hinglish).join(', ')
    items.push(line(`${capitalise(hinglish)} chhod diya`, `${hindi} छोड़ दिया`, `${english} skipped.`))
  }
  items.push(line("Save ke liye 'save karo' boliye", "सेव के लिए 'सेव करो' बोलिए", "Say ‘save’ when you're ready."))
  return items
}

function progressAfter(guided: GuidedProgress, measurements: Measurements): GuidedProgress {
  const index = guided.index + 1
  const skipped = guided.skipped.filter((field) => measurements[field] === null)
  return index >= FIELD_KEYS.length ? { index: FIELD_KEYS.length, skipped, done: true } : { index, skipped, done: false }
}

function guidedReply(guided: GuidedProgress, measurements: Measurements): ReadItem[] {
  return guided.done ? guidedDone(guided, measurements) : [guidedAsk(FIELD_KEYS[guided.index])]
}

export function currentGuidedField(state: Pick<SessionState, 'guided'>): FieldKey | null {
  const guided = state.guided
  return guided && !guided.done ? (FIELD_KEYS[guided.index] ?? null) : null
}

export function startGuided(state: SessionState): SessionState {
  const firstMissing = FIELD_KEYS.findIndex((field) => state.measurements[field] === null)
  const index = firstMissing < 0 ? 0 : firstMissing
  const guided: GuidedProgress = { index, skipped: [], done: false }
  const reply = [line('Fit pass shuru', 'फिट पास शुरू', 'Guided fit pass.'), guidedAsk(FIELD_KEYS[index], 'first')]
  return { ...state, guided, held: null, reply }
}

export function stopGuided(state: SessionState): SessionState {
  return { ...state, guided: null, held: null, reply: [] }
}

export function jumpToGuided(state: SessionState, field: FieldKey): SessionState {
  if (!state.guided) return state
  const guided: GuidedProgress = {
    ...state.guided,
    index: FIELD_KEYS.indexOf(field),
    done: false,
    skipped: state.guided.skipped.filter((skipped) => skipped !== field),
  }
  const reply = [guidedAsk(field)]
  return { ...state, guided, pending: null, held: null, reply }
}

export function skipGuidedField(state: SessionState): SessionState {
  const field = currentGuidedField(state)
  if (!state.guided || !field) return state
  const skipped = [...new Set([...state.guided.skipped, field])]
  const guided = progressAfter({ ...state.guided, skipped }, state.measurements)
  const f = FIELD_MAP[field]
  const reply = [line(`${capitalise(f.hinglish)} chhod diya`, `${f.deva} छोड़ दिया`, `${f.label} skipped.`), ...guidedReply(guided, state.measurements)]
  return { ...state, guided, pending: null, held: null, reply }
}

export function previousGuidedField(state: SessionState): SessionState {
  if (!state.guided) return state
  const index = Math.max(0, (state.guided.done ? FIELD_KEYS.length : state.guided.index) - 1)
  const field = FIELD_KEYS[index]
  const guided = { ...state.guided, index, done: false }
  return { ...state, guided, pending: null, held: null, reply: [guidedAsk(field, 'again')] }
}

function holdValue(field: FieldKey, value: number, transcript: string, ctx: SessionContext): HeldValue | null {
  const previous = ctx.previous?.[field] ?? null
  if (!isWithinRange(field, value)) return { field, value, reason: 'range', previous, transcript }
  if (previous !== null && Math.abs(value - previous) >= Math.max(2, previous * 0.1)) {
    return { field, value, reason: 'jump', previous, transcript }
  }
  return null
}

function heldPrompt(held: HeldValue): ReadItem {
  const field = FIELD_MAP[held.field]
  const english = toEnglish(held.value)
  const hindiNumber = toDeva(held.value)
  const hinglish = toHinglish(held.value)
  if (held.reason === 'jump' && held.previous !== null) {
    return line(
      `${capitalise(field.hinglish)} ${hinglish}? Pichhli baar ${toHinglish(held.previous)} tha — sahi hai?`,
      `${field.deva} ${hindiNumber}? पिछली बार ${toDeva(held.previous)} था। क्या यह सही है?`,
      `${field.label} ${english}? Last time it was ${toEnglish(held.previous)}. Is that right?`,
    )
  }
  const [min, max] = FIELD_MAP[held.field].range
  const high = held.value > max
  return line(
    `${capitalise(field.hinglish)} ${hinglish}? Yeh ${high ? 'zyada' : 'kam'} lag raha hai — sahi hai?`,
    `${field.deva} ${hindiNumber}? यह नाप सामान्य सीमा से ${high ? 'ऊपर' : 'नीचे'} लग रहा है। क्या यह सही है?`,
    `${field.label} ${english}? A typical value is ${min} to ${max} inches. Is that right?`,
  )
}

export function answerHeldValue(state: SessionState, accept: boolean, now = Date.now()): SessionState {
  const held = state.held
  if (!held) return state
  if (!accept) {
    const reply = [guidedAsk(held.field, 'again')]
    return {
      ...state,
      held: null,
      reply,
      exchange: state.exchange ? { ...state.exchange, outcome: 'rejected', reply, at: now } : null,
    }
  }

  const applied = applyValues(state.measurements, state.corrections, [{ field: held.field, value: held.value }], now)
  let guided = state.guided
  if (guided && currentGuidedField(state) === held.field) guided = progressAfter(guided, applied.measurements)
  const reply = [...applied.changes.map(readItemForChange), ...(guided && guided !== state.guided ? guidedReply(guided, applied.measurements) : [])]
  const exchange: Exchange = {
    id: nextKey(),
    transcript: held.transcript,
    source: state.exchange?.source ?? 'live',
    segments: state.exchange?.segments ?? [{ text: held.transcript, kind: 'plain' }],
    changes: applied.changes,
    outcome: 'updated',
    reply,
    at: now,
  }
  return {
    ...state,
    measurements: applied.measurements,
    corrections: applied.corrections,
    guided,
    held: null,
    undoSnapshot: applied.changes.some((change) => change.kind !== 'same') ? undoSnapshot({ ...state, held: null }) : state.undoSnapshot,
    beforeExchange: snapshot(state),
    exchange,
    reply,
    flash: applied.changes.length ? { fields: applied.changes.map((change) => change.field), key: nextKey() } : state.flash,
  }
}

function recordGuidedCommand(
  state: SessionState,
  next: SessionState,
  transcript: string,
  source: InputSource,
  segments: Segment[],
  outcome: Outcome,
  now: number,
): SessionState {
  const reply = next.reply
  return {
    ...next,
    beforeExchange: snapshot(state),
    exchange: { id: nextKey(), transcript, source, segments, changes: [], outcome, reply, at: now },
  }
}

export function submitUtterance(
  state: SessionState,
  transcript: string,
  source: InputSource,
  ctx: SessionContext,
  now = Date.now(),
): SessionState {
  const parsed = parseUtterance(transcript)
  if (parsed.note) {
    const notes = [state.notes.trim(), parsed.note].filter(Boolean).join('\n')
    const reply = [line(`Note: ${parsed.note}`, `नोट: ${parsed.note}`, `Note saved: ${parsed.note}`)]
    return {
      ...state,
      notes,
      undoSnapshot: undoSnapshot(state),
      beforeExchange: snapshot(state),
      detectedCustomer: parsed.customer ?? state.detectedCustomer,
      exchange: {
        id: nextKey(),
        transcript,
        source,
        segments: parsed.segments,
        changes: [],
        outcome: 'noteAdded',
        reply,
        at: now,
      },
      reply,
    }
  }
  if (state.held) {
    if (parsed.intent === 'accept' || parsed.intent === 'confirm') return answerHeldValue(state, true, now)
    if (parsed.intent === 'reject') {
      const withoutNo = transcript.replace(/\b(nahi|nahin|no)\b/i, '').trim()
      if (withoutNo && (parsed.orphans.length || parsed.updates.length)) {
        const retried = submitUtterance({ ...state, held: null }, withoutNo, source, ctx, now)
        return {
          ...retried,
          exchange: retried.exchange ? { ...retried.exchange, transcript, segments: parsed.segments } : retried.exchange,
        }
      }
      return answerHeldValue(state, false, now)
    }
    return {
      ...state,
      reply: [heldPrompt(state.held)],
    }
  }
  if (state.guided && parsed.intent === 'skip') {
    return recordGuidedCommand(state, skipGuidedField(state), transcript, source, parsed.segments, 'skip', now)
  }
  if (state.guided && parsed.intent === 'back') {
    return recordGuidedCommand(state, previousGuidedField(state), transcript, source, parsed.segments, 'jump', now)
  }
  if (state.guided && parsed.intent === 'repeat') {
    const next = { ...state, reply: state.reply.length ? state.reply : [guidedAsk(currentGuidedField(state) ?? FIELD_KEYS[0], 'again')] }
    return recordGuidedCommand(state, next, transcript, source, parsed.segments, 'repeat', now)
  }
  let updates = parsed.updates
  let orphanValues = parsed.orphans

  // In a guided pass, a number by itself belongs to the highlighted point.
  const current = currentGuidedField(state)
  if (current && !updates.length && orphanValues.length) {
    updates = [{ field: current, value: orphanValues[0] }]
    orphanValues = orphanValues.slice(1)
  }

  let held: HeldValue | null = null
  const currentValue = current ? updates.find((update) => update.field === current) : undefined
  if (current && currentValue && state.measurements[current] !== currentValue.value) {
    held = holdValue(current, currentValue.value, transcript, ctx)
    if (held) updates = updates.filter((update) => update.field !== current)
  }

  // Answering a clarification by voice: "Sleeve."
  const resolvesPending =
    state.pending !== null && !updates.length && !parsed.orphans.length && parsed.bareFields.length > 0
  if (resolvesPending && state.pending) {
    updates = [{ field: parsed.bareFields[0], value: state.pending.value }]
  }

  const applied = applyValues(state.measurements, state.corrections, updates, now)
  const newPending = orphanValues.length ? { value: orphanValues[0], transcript } : null

  let outcome: Outcome
  const reply: ReadItem[] = []
  if (parsed.customer && !resolvesPending) {
    const garment = parsed.garment ?? ctx.garment
    reply.push(line(`${parsed.customer}, ${garment.toLowerCase()}`, `${parsed.customer}, ${hindiGarmentName(garment)}`, `${parsed.customer}, ${garment}`))
  }

  if (applied.changes.length) {
    reply.push(...applied.changes.map(readItemForChange))
    outcome = held ? 'checkValue' : newPending ? 'clarify' : 'updated'
    if (newPending) reply.push(clarifyLine(newPending.value))
    if (held) reply.push(heldPrompt(held))
  } else if (newPending) {
    outcome = 'clarify'
    reply.push(clarifyLine(newPending.value))
  } else if (held) {
    outcome = 'checkValue'
    reply.push(heldPrompt(held))
  } else if (parsed.intent === 'confirm') {
    outcome = 'confirm'
    reply.push(line('Order dekh lijiye, phir save kijiye', 'ऑर्डर देख लीजिए, फिर सेव कीजिए।', 'Please review the order, then save.'))
  } else if (parsed.intent === 'readBack') {
    outcome = 'readBack'
    reply.push(...fullReadBack(applied.measurements, ctx))
  } else if (parsed.bareFields.length) {
    const f = FIELD_MAP[parsed.bareFields[0]]
    outcome = 'needValue'
    reply.push(line(`${capitalise(f.hinglish)} — kitna?`, `${f.deva} — कितना?`, `${f.label} — how much?`))
  } else {
    outcome = reply.length ? 'updated' : 'nothing'
    if (!reply.length) {
      reply.push(
        line(
          'Naap samajh nahi aaya — phir se boliye',
          'नाप समझ नहीं आया, फिर से बोलिए।',
          "Sorry, I didn't catch a measurement. Please say it again.",
        ),
      )
    }
  }

  const pending = newPending ?? (applied.changes.length ? null : state.pending)
  const changedFields = applied.changes.map((c) => c.field)
  let guided = state.guided
  let finalReply = reply
  if (guided && current && applied.changes.some((change) => change.field === current)) {
    guided = progressAfter(guided, applied.measurements)
    finalReply = [...finalReply, ...guidedReply(guided, applied.measurements)]
  }

  return {
    ...state,
    measurements: applied.measurements,
    corrections: applied.corrections,
    undoSnapshot: applied.changes.some((change) => change.kind !== 'same') ? undoSnapshot(state) : state.undoSnapshot,
    pending,
    guided,
    held,
    beforeExchange: snapshot(state),
    detectedCustomer: parsed.customer ?? state.detectedCustomer,
    exchange: {
      id: nextKey(),
      transcript,
      source,
      segments: parsed.segments,
      changes: applied.changes,
      outcome,
      reply: finalReply,
      at: now,
    },
    reply: finalReply,
    flash: changedFields.length ? { fields: changedFields, key: nextKey() } : state.flash,
  }
}

/** Re-applies an edited transcript in place of the last one. */
export function reviseLastUtterance(
  state: SessionState,
  transcript: string,
  ctx: SessionContext,
  now = Date.now(),
): SessionState {
  const before = state.beforeExchange
  const base = before ? { ...state, ...before, undoSnapshot: null } : state
  return submitUtterance(base, transcript, 'typed', ctx, now)
}

/** The tailor chose which measurement an ambiguous value belongs to. */
export function resolvePending(state: SessionState, field: FieldKey, now = Date.now()): SessionState {
  if (!state.pending) return state
  const applied = applyValues(state.measurements, state.corrections, [{ field, value: state.pending.value }], now)
  const prev = state.exchange
  const reply = applied.changes.map(readItemForChange)
  return {
    ...state,
    measurements: applied.measurements,
    corrections: applied.corrections,
    undoSnapshot: applied.changes.some((change) => change.kind !== 'same') ? undoSnapshot(state) : state.undoSnapshot,
    pending: null,
    beforeExchange: snapshot(state),
    exchange: {
      id: nextKey(),
      transcript: state.pending.transcript,
      source: prev?.source ?? 'typed',
      segments: prev?.segments ?? [{ text: state.pending.transcript, kind: 'plain' }],
      changes: applied.changes,
      outcome: 'updated',
      reply,
      at: now,
    },
    reply,
    flash: { fields: [field], key: nextKey() },
  }
}

export function dismissPending(state: SessionState): SessionState {
  return { ...state, pending: null }
}

/** Direct touch correction of one field. */
export function setFieldValue(
  state: SessionState,
  field: FieldKey,
  value: number | null,
  now = Date.now(),
): { state: SessionState; change: Change } {
  const applied = applyValues(state.measurements, state.corrections, [{ field, value }], now)
  const change = applied.changes[0]
  let guided = state.guided
  let reply = [readItemForChange(change)]
  if (guided && currentGuidedField(state) === field && value !== null) {
    guided = progressAfter(guided, applied.measurements)
    reply = [...reply, ...guidedReply(guided, applied.measurements)]
  }
  return {
    change,
    state: {
      ...state,
      measurements: applied.measurements,
      corrections: applied.corrections,
      guided,
      held: state.held?.field === field ? null : state.held,
      undoSnapshot: change.kind === 'same' ? state.undoSnapshot : undoSnapshot({ ...state, held: null }),
      // A manual edit invalidates the "edit last transcript" snapshot.
      beforeExchange: null,
      flash: { fields: [field], key: nextKey() },
      reply,
    },
  }
}

/** Latest correction per field, for the "was 5¼" annotation. */
export function latestCorrections(corrections: Correction[]): Partial<Record<FieldKey, Correction>> {
  const out: Partial<Record<FieldKey, Correction>> = {}
  for (const c of corrections) {
    const existing = out[c.field]
    if (!existing || existing.at <= c.at) out[c.field] = c
  }
  return out
}
