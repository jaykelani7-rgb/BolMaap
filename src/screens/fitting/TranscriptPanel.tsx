import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, CircleHelp, Keyboard, Pencil, Play } from 'lucide-react'
import { LogoMark } from '@/components/Brand'
import { MeasureValue } from '@/components/MeasureValue'
import type { InputMode, VoicePhase } from '@/hooks/useVoice'
import { FIELD_MAP } from '@/lib/fields'
import { formatInches, formatTime } from '@/lib/format'
import { cx } from '@/lib/palette'
import type { Exchange, Pending, ReadItem } from '@/lib/session'
import styles from './TranscriptPanel.module.css'

interface Props {
  exchange: Exchange | null
  interim: string
  phase: VoicePhase
  mode: InputMode
  reading: { items: ReadItem[]; index: number } | null
  pending: Pending | null
  answerPhrase: string
  onSubmitText: (text: string, revise: boolean) => void
  onDismissPending: () => void
  onPlayAnswer: () => void
}

const SOURCE_LABEL = { demo: 'Demo script · simulated', live: 'Live mic', typed: 'Typed', undo: 'Undo' }

function Changes({ exchange }: { exchange: Exchange }) {
  if (!exchange.changes.length) {
    const message =
      exchange.outcome === 'clarify'
        ? 'Nothing changed — waiting for the measurement name.'
        : exchange.outcome === 'needValue'
          ? 'Heard a measurement name without a value.'
          : exchange.outcome === 'confirm'
            ? 'Asked to save — review the order.'
            : exchange.outcome === 'readBack'
              ? 'Asked for a read-back.'
              : exchange.outcome === 'checkValue'
                ? 'This value needs a quick confirmation before it is saved.'
                : exchange.outcome === 'rejected'
                  ? 'Value not saved. Say it again or adjust it by hand.'
              : exchange.outcome === 'skip'
                ? 'Point skipped. You can return to it from the progress strip.'
                : exchange.outcome === 'jump'
                  ? 'Moved back to the previous point.'
                  : exchange.outcome === 'repeat'
                    ? 'Repeated the current prompt.'
                    : 'No measurement recognised. Edit the transcript or speak again.'
    return <p className={cx(styles.note, exchange.outcome === 'nothing' && styles.noteWarn)}>{message}</p>
  }
  return (
    <ul className={styles.changes} aria-label="Changes from this phrase">
      {exchange.changes.map((c) => {
        const f = FIELD_MAP[c.field]
        return (
          <li key={c.field} className={cx(styles.change, styles[c.kind])}>
            <span className={styles.changeLabel}>{f.label}</span>
            {c.kind === 'corrected' ? (
              <span className={styles.changeValue}>
                <s>{formatInches(c.from)}</s>
                <ArrowRight size={11} strokeWidth={2} aria-label="changed to" />
                {formatInches(c.to)}
              </span>
            ) : (
              <span className={styles.changeValue}>{formatInches(c.to)}</span>
            )}
            <span className={styles.changeKind}>
              {c.kind === 'corrected' ? 'corrected' : c.kind === 'same' ? 'unchanged' : c.kind === 'cleared' ? 'cleared' : 'new'}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

export function TranscriptPanel({
  exchange,
  interim,
  phase,
  mode,
  reading,
  pending,
  answerPhrase,
  onSubmitText,
  onDismissPending,
  onPlayAnswer,
}: Props) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [revising, setRevising] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const busy = phase !== 'idle'
  const hearing = phase === 'listening' || phase === 'processing'

  useEffect(() => {
    if (editing) textareaRef.current?.focus()
  }, [editing])

  useEffect(() => {
    if (busy) setEditing(false)
  }, [busy])

  const startEdit = (revise: boolean) => {
    setDraft(revise && exchange ? exchange.transcript : '')
    setRevising(revise)
    setEditing(true)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    onSubmitText(text, revising)
    setEditing(false)
  }

  const replyItems = reading?.items ?? exchange?.reply ?? []
  const speaking = phase === 'speaking' && reading

  return (
    <section className={styles.panel} aria-label="Transcript">
      {pending && !hearing && (
        <div className={styles.clarify} role="alert">
          <p className={styles.clarifyKicker}>
            <CircleHelp size={14} strokeWidth={2} aria-hidden="true" />
            Needs clarification
          </p>
          <p className={styles.clarifyQuestion}>
            <MeasureValue value={pending.value} size="md" />
            <span>— for which measurement?</span>
          </p>
          <p className={styles.clarifyBody}>
            “{pending.transcript}” has a value but no measurement name, so nothing was changed. Say the name, or tap
            the measurement it belongs to.
          </p>
          <div className={styles.clarifyActions}>
            {mode === 'demo' && (
              <button type="button" className={styles.clarifyPlay} onClick={onPlayAnswer} disabled={busy}>
                <Play size={13} strokeWidth={2} aria-hidden="true" />
                Answer “{answerPhrase}”
              </button>
            )}
            <button type="button" className={styles.clarifyDismiss} onClick={onDismissPending}>
              Leave unchanged
            </button>
          </div>
        </div>
      )}

      <div className={styles.head}>
        <span className={styles.who}>
          <span className={cx(styles.dot, hearing && styles.dotLive)} aria-hidden="true" />
          {hearing ? (phase === 'listening' ? 'Hearing' : 'Heard') : 'Tailor'}
        </span>
        <span className={styles.source}>
          {hearing
            ? mode === 'demo'
              ? SOURCE_LABEL.demo
              : SOURCE_LABEL.live
            : exchange
              ? `${SOURCE_LABEL[exchange.source]} · ${formatTime(exchange.at)}`
              : ''}
        </span>
        {!editing && !busy && (
          <span className={styles.tools}>
            {exchange && exchange.source !== 'undo' && (
              <button type="button" className={styles.tool} onClick={() => startEdit(true)}>
                <Pencil size={13} strokeWidth={1.75} aria-hidden="true" />
                Edit
              </button>
            )}
            <button type="button" className={styles.tool} onClick={() => startEdit(false)}>
              <Keyboard size={14} strokeWidth={1.75} aria-hidden="true" />
              Type
            </button>
          </span>
        )}
      </div>

      {editing ? (
        <form className={styles.editor} onSubmit={submit}>
          <label htmlFor="transcript-edit" className="sr-only">
            {revising ? 'Edit the last transcript' : 'Type a phrase'}
          </label>
          <textarea
            id="transcript-edit"
            ref={textareaRef}
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) submit(e)
            }}
            placeholder="Bust chhattis, kamar tees…"
            spellCheck={false}
          />
          <p className={styles.editorHint}>
            {revising
              ? 'Re-applies in place of the last phrase — earlier measurements stay as they are.'
              : 'Parsed exactly like a spoken phrase.'}
          </p>
          <div className={styles.editorActions}>
            <button type="button" className={styles.ghost} onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button type="submit" className={styles.apply} disabled={!draft.trim()}>
              {revising ? 'Re-apply' : 'Apply'}
            </button>
          </div>
        </form>
      ) : (
        <p className={cx(styles.text, hearing && styles.textLive)} aria-live="polite">
          {hearing ? (
            <>
              {interim ? `“${interim}` : <span className={styles.placeholder}>Listening</span>}
              {phase === 'listening' && <span className={styles.caret} aria-hidden="true" />}
              {interim && phase === 'processing' ? '”' : ''}
            </>
          ) : exchange ? (
            <>
              “
              {exchange.segments.map((seg, i) => (
                <span key={i} className={styles[seg.kind]}>
                  {seg.text}
                </span>
              ))}
              ”
            </>
          ) : (
            <span className={styles.placeholder}>
              Tap the microphone and speak — “Bust chhattis, kamar tees, sleeve sawa paanch.”
            </span>
          )}
        </p>
      )}

      {exchange && !hearing && !editing && <Changes exchange={exchange} />}

      {replyItems.length > 0 && !hearing && (
        <div className={cx(styles.reply, speaking && styles.replyLive)}>
          <span className={styles.who}>
            <LogoMark size={14} />
            {speaking ? 'BolMaap · reading back' : 'BolMaap'}
          </span>
          <p className={styles.replyText}>
            {replyItems.map((item, i) => (
              <span
                key={i}
                className={cx(
                  styles.replyItem,
                  speaking && i === reading.index && styles.current,
                  speaking && i < reading.index && styles.done,
                )}
              >
                {item.text}
                {i < replyItems.length - 1 ? ', ' : item.text.endsWith('?') ? '' : '.'}
              </span>
            ))}
          </p>
        </div>
      )}
    </section>
  )
}
