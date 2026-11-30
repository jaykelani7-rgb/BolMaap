import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Volume2, VolumeX, X } from 'lucide-react'
import { BlouseDraft } from '@/components/BlouseDraft'
import type { Unit } from '@/components/MeasureValue'
import { useVoice, type InputMode, type TranscriptResult } from '@/hooks/useVoice'
import { DEMO_ANSWER, DEMO_SCRIPT, GUIDED_SCRIPT } from '@/lib/demo'
import { countRecorded, type FieldKey, type Measurements } from '@/lib/fields'
import { orderLabel } from '@/lib/format'
import { previousFor, type Correction, type Draft, type Order } from '@/lib/orders'
import { cx } from '@/lib/palette'
import {
  answerHeldValue,
  createSession,
  dismissPending,
  fullReadBack,
  jumpToGuided,
  latestCorrections,
  previousGuidedField,
  resolvePending,
  reviseLastUtterance,
  setFieldValue,
  skipGuidedField,
  startGuided,
  stopGuided,
  submitUtterance,
  undoLastChange,
  type SessionState,
} from '@/lib/session'
import {
  getReadLanguagePreference,
  getSpeechSupport,
  pickVoice,
  primeVoices,
  saveReadLanguagePreference,
  type VoiceLanguage,
} from '@/lib/speech'
import { MeasurementGrid } from './fitting/MeasurementGrid'
import { GuidedStage, PointStrip } from './fitting/GuidedStage'
import { ConfirmSheet, EditSheet } from './fitting/Sheets'
import { TranscriptPanel } from './fitting/TranscriptPanel'
import { VoiceDock } from './fitting/VoiceDock'
import styles from './ActiveFitting.module.css'

export interface FittingResult {
  customer: string
  notes: string
  measurements: Measurements
  corrections: Correction[]
  readBack: boolean
}

interface Props {
  draft: Draft
  orders: Order[]
  onSave: (result: FittingResult) => void
  onLeave: (result: FittingResult) => void
}

export function ActiveFitting({ draft, orders, onSave, onLeave }: Props) {
  const browserSupport = useMemo(getSpeechSupport, [])
  const [speechReady, setSpeechReady] = useState(false)
  const [readBackReady, setReadBackReady] = useState(false)
  const support = useMemo(
    () => ({ ...browserSupport, recognition: browserSupport.recognition && speechReady }),
    [browserSupport, speechReady],
  )
  const [session, setSession] = useState(() => createSession(draft.measurements, draft.corrections, draft.notes))
  const sessionRef = useRef(session)
  const commit = useCallback((next: SessionState) => {
    sessionRef.current = next
    setSession(next)
  }, [])

  const [customer, setCustomerState] = useState(draft.customer)
  const previous = useMemo(() => previousFor(orders, customer, draft.id), [orders, customer, draft.id])
  const customerRef = useRef(customer)
  const setCustomer = (name: string) => {
    customerRef.current = name
    setCustomerState(name)
  }

  const [mode, setMode] = useState<InputMode>('demo')
  const [muted, setMuted] = useState(false)
  const [readLanguage, setReadLanguage] = useState<VoiceLanguage>(getReadLanguagePreference)
  const [handsFree, setHandsFree] = useState(true)
  const [unit, setUnit] = useState<Unit>('in')
  const [demoIndex, setDemoIndex] = useState(0)
  const [editField, setEditField] = useState<FieldKey | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [readBackKey, setReadBackKey] = useState<number | null>(null)
  const [voiceLabel, setVoiceLabel] = useState(() => pickVoice('en').label)
  const [recent, setRecent] = useState<FieldKey[]>([])

  useEffect(() => primeVoices(() => setVoiceLabel(pickVoice('en').label)), [])

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/health', { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((health: { speechToText?: boolean; textToSpeech?: boolean } | null) => {
        setSpeechReady(Boolean(health?.speechToText))
        setReadBackReady(Boolean(health?.textToSpeech))
      })
      .catch(() => setSpeechReady(false))
    return () => controller.abort()
  }, [])

  const ctx = () => ({ customer: customerRef.current, garment: draft.garment, previous: previous?.measurements ?? null })
  const changeReadLanguage = (language: VoiceLanguage) => {
    setReadLanguage(language)
    saveReadLanguagePreference(language)
  }

  /** Applies a new session state and decides what BolMaap says back. */
  const respond = (next: SessionState): TranscriptResult => {
    commit(next)
    if (next.detectedCustomer && !customerRef.current.trim()) setCustomer(next.detectedCustomer)
    const exchange = next.exchange
    if (!exchange) return { reply: [], resume: false }
    if (exchange.outcome === 'confirm') {
      setConfirmOpen(true)
      setReadBackKey(next.flash.key)
      return { reply: [...fullReadBack(next.measurements, ctx()), ...exchange.reply], resume: false }
    }
    if (exchange.outcome === 'readBack') setReadBackKey(next.flash.key)
    return { reply: next.reply, resume: true }
  }

  const voice = useVoice({
    mode,
    muted,
    readLanguage,
    handsFree,
    onTranscript: (text, source) => respond(submitUtterance(sessionRef.current, text, source, ctx())),
  })

  // Keep the pattern draft lit for a moment after a change.
  useEffect(() => {
    if (!session.flash.fields.length) return
    setRecent(session.flash.fields)
    const t = window.setTimeout(() => setRecent([]), 2600)
    return () => window.clearTimeout(t)
  }, [session.flash])

  const pending = session.pending
  const guided = session.guided
  const script = guided ? GUIDED_SCRIPT : DEMO_SCRIPT
  const answering = pending !== null && !guided
  const nextIndex = answering ? -1 : demoIndex % script.length
  const nextPhrase = answering ? DEMO_ANSWER : script[nextIndex]
  const recorded = countRecorded(session.measurements)
  const readingField = voice.reading ? (voice.reading.items[voice.reading.index]?.field ?? null) : null
  const readBackFresh = readBackKey !== null && readBackKey === session.flash.key
  const corrections = useMemo(() => latestCorrections(session.corrections), [session.corrections])

  const playDemo = (index: number) => {
    setDemoIndex(index + 1)
    voice.listenDemo(script[index].text)
  }

  const onMic = () => {
    if (voice.phase === 'idle' && mode === 'demo') {
      if (answering) voice.listenDemo(DEMO_ANSWER.text)
      else playDemo(nextIndex)
      return
    }
    voice.toggle()
  }
  const onMicRef = useRef(onMic)
  useEffect(() => {
    onMicRef.current = onMic
  })

  const readBackAll = () => {
    voice.speak(fullReadBack(sessionRef.current.measurements, ctx()))
    setReadBackKey(sessionRef.current.flash.key)
  }

  const selectField = (field: FieldKey) => {
    if (pending) {
      const next = resolvePending(sessionRef.current, field)
      commit(next)
      if (next.exchange) voice.speak(next.exchange.reply, true)
      return
    }
    if (sessionRef.current.guided) {
      const next = jumpToGuided(sessionRef.current, field)
      commit(next)
      voice.speak(next.reply, true)
      return
    }
    if (voice.phase === 'speaking') voice.stopAll()
    setEditField(field)
  }

  const setValue = (value: number | null) => {
    if (!editField) return
    const { state, change } = setFieldValue(sessionRef.current, editField, value)
    commit(state)
    setEditField(null)
    if (change.kind !== 'same') voice.speak(state.reply, true)
  }

  const act = (next: SessionState) => {
    voice.stopAll()
    commit(next)
    if (next.reply.length) voice.speak(next.reply, true)
  }

  const toggleGuided = () => {
    setDemoIndex(0)
    if (sessionRef.current.guided) act(stopGuided(sessionRef.current))
    else act(startGuided(sessionRef.current))
  }

  const submitText = (text: string, revise: boolean) => {
    voice.stopAll()
    const next = revise
      ? reviseLastUtterance(sessionRef.current, text, ctx())
      : submitUtterance(sessionRef.current, text, 'typed', ctx())
    voice.speak(respond(next).reply)
  }

  const undoLast = () => {
    const next = undoLastChange(sessionRef.current)
    if (!next) return
    commit(next)
    voice.speak(next.exchange?.reply ?? [])
  }

  const result = (): FittingResult => ({
    customer: customerRef.current,
    notes: sessionRef.current.notes,
    measurements: sessionRef.current.measurements,
    corrections: sessionRef.current.corrections,
    readBack: readBackKey !== null && readBackKey === sessionRef.current.flash.key,
  })

  const leave = () => {
    voice.stopAll()
    onLeave(result())
  }

  const save = () => {
    voice.stopAll()
    onSave(result())
  }

  // Space bar toggles the microphone on keyboards, outside of form fields and dialogs.
  const sheetOpen = confirmOpen || editField !== null
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || sheetOpen) return
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, select, button, [contenteditable="true"]')) return
      e.preventDefault()
      onMicRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheetOpen])

  return (
    <div className={cx(styles.screen, voice.phase !== 'idle' && styles.active)}>
      <header className={styles.header}>
        <button type="button" className={styles.close} onClick={leave} aria-label="Leave fitting">
          <X size={22} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <div className={styles.who}>
          <p className={styles.meta}>
            <span>{orderLabel(draft.number)}</span>
            <span>{draft.garment}</span>
            {previous && <span className={styles.returning}>Returning</span>}
          </p>
          <h1 className={styles.customer}>{customer || <em>New customer</em>}</h1>
        </div>
        <div className={styles.tools}>
          <div className={styles.unit} role="group" aria-label="Units">
            <button type="button" aria-pressed={unit === 'in'} onClick={() => setUnit('in')}>
              in
            </button>
            <button type="button" aria-pressed={unit === 'cm'} onClick={() => setUnit('cm')}>
              cm
            </button>
          </div>
          <div className={styles.unit} role="group" aria-label="Read-back language">
            <button
              type="button"
              aria-pressed={readLanguage === 'hi'}
              onClick={() => changeReadLanguage('hi')}
              title="Read back in Hindi"
              aria-label="Read back in Hindi"
            >
              हि
            </button>
            <button
              type="button"
              aria-pressed={readLanguage === 'en'}
              onClick={() => changeReadLanguage('en')}
              title="Read back in English"
              aria-label="Read back in English"
            >
              EN
            </button>
          </div>
          <button
            type="button"
            className={styles.iconBtn}
            aria-pressed={muted}
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Turn on spoken read-back' : 'Mute spoken read-back'}
            title={muted ? 'Read-back is visual only' : 'Read-back is spoken'}
          >
            {muted ? (
              <VolumeX size={18} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Volume2 size={18} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <main className={styles.main}>
        {guided ? (
          <>
            <PointStrip measurements={session.measurements} guided={guided} onSelect={selectField} />
            <GuidedStage
              guided={guided}
              measurements={session.measurements}
              previous={previous?.measurements ?? null}
              held={session.held}
              phase={voice.phase}
              unit={unit}
              onSelect={selectField}
              onAdjust={setEditField}
              onConfirm={(accept) => act(answerHeldValue(sessionRef.current, accept))}
              onBack={() => act(previousGuidedField(sessionRef.current))}
              onSkip={() => act(skipGuidedField(sessionRef.current))}
              onReview={() => setConfirmOpen(true)}
              onEnd={toggleGuided}
            />
          </>
        ) : (
          <MeasurementGrid
            measurements={session.measurements}
            corrections={corrections}
            flash={session.flash}
            readingField={readingField}
            pendingValue={pending && voice.phase !== 'listening' ? pending.value : null}
            previous={previous?.measurements ?? null}
            unit={unit}
            guided={false}
            onToggleGuided={toggleGuided}
            onSelect={selectField}
          />
        )}

        <div className={styles.lower}>
          <TranscriptPanel
            exchange={session.exchange}
            interim={voice.interim}
            phase={voice.phase}
            mode={mode}
            reading={voice.reading}
            pending={pending}
            answerPhrase={DEMO_ANSWER.text}
            onSubmitText={submitText}
            onDismissPending={() => commit(dismissPending(sessionRef.current))}
            onPlayAnswer={() => voice.listenDemo(DEMO_ANSWER.text)}
          />
          {!guided && (
            <figure className={styles.figure}>
              <BlouseDraft measurements={session.measurements} active={readingField ? [readingField] : recent} />
              <figcaption>
                <span>Draft reference</span>
                <span>Front bodice &amp; sleeve</span>
              </figcaption>
            </figure>
          )}
        </div>

        {session.notes && (
          <p className={styles.notes}>
            <span className={styles.notesLabel}>Notes</span>
            <span className={styles.noteEntries}>
              {session.notes.split('\n').map((note, index) => (
                <span key={`${index}-${note}`} className={styles.noteEntry}>{note}</span>
              ))}
            </span>
          </p>
        )}
      </main>

      <div className={styles.dock}>
        <VoiceDock
          phase={voice.phase}
          mode={mode}
          autoStopAvailable={voice.autoStopAvailable}
          silencePending={voice.silencePending}
          undoAvailable={session.undoSnapshot !== null}
          readLanguage={readLanguage}
          support={support}
          activity={voice.activity}
          handsFree={handsFree}
          muted={muted}
          voiceLabel={readLanguage === 'hi' ? (readBackReady ? 'Hindi · Sarvam' : pickVoice('hi').label) : voiceLabel}
          script={script}
          nextPhrase={nextPhrase}
          nextIndex={nextIndex}
          recorded={recorded}
          notesPresent={Boolean(session.notes.trim())}
          error={voice.error}
          onModeChange={setMode}
          onHandsFreeChange={setHandsFree}
          onPlay={playDemo}
          onMic={onMic}
          onUndo={undoLast}
          onReadBack={readBackAll}
          onSave={() => setConfirmOpen(true)}
        />
      </div>

      <EditSheet
        field={editField}
        current={editField ? session.measurements[editField] : null}
        previous={editField ? (previous?.measurements[editField] ?? null) : null}
        unit={unit}
        onClose={() => setEditField(null)}
        onSet={setValue}
      />
      <ConfirmSheet
        open={confirmOpen}
        number={draft.number}
        customer={customer}
        garment={draft.garment}
        notes={session.notes}
        measurements={session.measurements}
        readingField={readingField}
        speaking={voice.phase === 'speaking'}
        readBackFresh={readBackFresh}
        onClose={() => setConfirmOpen(false)}
        onReadBack={readBackAll}
        onConfirm={save}
      />
    </div>
  )
}
