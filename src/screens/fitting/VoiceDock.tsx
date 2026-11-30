import { Check, Mic, Play, ScrollText, Undo2, Volume2 } from 'lucide-react'
import { MicButton } from '@/components/MicButton'
import { Waveform } from '@/components/Waveform'
import type { InputMode, VoicePhase } from '@/hooks/useVoice'
import type { DemoPhrase } from '@/lib/demo'
import { cx } from '@/lib/palette'
import type { SpeechSupport, VoiceLanguage } from '@/lib/speech'
import styles from './VoiceDock.module.css'

interface Props {
  phase: VoicePhase
  mode: InputMode
  autoStopAvailable: boolean
  silencePending: boolean
  undoAvailable: boolean
  readLanguage: VoiceLanguage
  support: SpeechSupport
  activity: number
  handsFree: boolean
  muted: boolean
  voiceLabel: string
  script: DemoPhrase[]
  nextPhrase: DemoPhrase
  nextIndex: number
  recorded: number
  notesPresent: boolean
  error: string | null
  onModeChange: (mode: InputMode) => void
  onHandsFreeChange: (value: boolean) => void
  onPlay: (index: number) => void
  onMic: () => void
  onUndo: () => void
  onReadBack: () => void
  onSave: () => void
}

const STATUS: Record<VoicePhase, string> = {
  idle: 'Ready',
  listening: 'Listening',
  processing: 'Understanding',
  speaking: 'Reading back',
}

function hintFor(
  phase: VoicePhase,
  mode: InputMode,
  next: DemoPhrase,
  autoStopAvailable: boolean,
  silencePending: boolean,
): string {
  if (phase === 'listening') {
    if (mode === 'demo') return 'Playing scripted phrase — tap to stop'
    if (silencePending) return 'Pause heard — finishing in a moment'
    return autoStopAvailable ? 'Speak naturally — stops after a short pause' : 'Speak now — tap when you finish'
  }
  if (phase === 'processing') return 'Reading the numbers…'
  if (phase === 'speaking') return 'Reading back — tap to stop'
  if (mode === 'demo') return `Tap to play: ${next.label.toLowerCase()}`
  return 'Tap and speak measurements or order notes'
}

export function VoiceDock({
  phase,
  mode,
  autoStopAvailable,
  silencePending,
  undoAvailable,
  readLanguage,
  support,
  activity,
  handsFree,
  muted,
  voiceLabel,
  script,
  nextPhrase,
  nextIndex,
  recorded,
  notesPresent,
  error,
  onModeChange,
  onHandsFreeChange,
  onPlay,
  onMic,
  onUndo,
  onReadBack,
  onSave,
}: Props) {
  const busy = phase !== 'idle'
  const simulated = mode === 'demo' && phase === 'listening'

  return (
    <section className={cx(styles.dock, styles[phase])} aria-label="Voice controls">
      <div className={styles.top}>
        <div className={styles.modes} role="radiogroup" aria-label="Input source">
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'demo'}
            className={cx(styles.mode, mode === 'demo' && styles.modeOn)}
            onClick={() => onModeChange('demo')}
          >
            <ScrollText size={14} strokeWidth={1.75} aria-hidden="true" />
            Demo script
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'live'}
            className={cx(styles.mode, mode === 'live' && styles.modeOn)}
            onClick={() => onModeChange('live')}
            disabled={!support.recognition}
            title={support.recognition ? 'Record and send this clip for transcription' : 'Live transcription is unavailable. Check the browser microphone and server setup.'}
          >
            <Mic size={14} strokeWidth={1.75} aria-hidden="true" />
            Live mic
          </button>
        </div>
        <p className={styles.status} aria-live="polite">
          <span className={styles.statusDot} aria-hidden="true" />
          {simulated ? 'Simulated' : phase === 'listening' && mode === 'live' && silencePending ? 'Finishing' : STATUS[phase]}
        </p>
      </div>

      {mode === 'demo' ? (
        <div className={styles.script}>
          <p className={styles.scriptNote}>
            <span className={styles.scriptTag}>Simulated input</span>
            <span className={styles.scriptMore}>Plays a scripted phrase. </span>Your microphone is not used.
          </p>
          <ol className={styles.phrases} aria-label="Demo phrases">
            {script.map((phrase, i) => (
              <li key={phrase.id}>
                <button
                  type="button"
                  className={cx(styles.phrase, i === nextIndex && styles.phraseNext)}
                  onClick={() => onPlay(i)}
                  disabled={busy}
                >
                  <span className={styles.phraseLabel}>
                    <Play size={10} strokeWidth={0} fill="currentColor" aria-hidden="true" />
                    {String(i + 1).padStart(2, '0')} {phrase.label}
                  </span>
                  <span className={styles.phraseText}>“{phrase.text}”</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className={styles.live}>
          <p className={styles.scriptNote}>
            Speak measurements or notes in Hinglish. Say “note” before unusual details; delivery dates and blouse styles are also recognized. {autoStopAvailable ? 'BolMaap stops after a short pause; tap anytime to stop.' : 'Tap the microphone when you finish.'} The recording is sent to Sarvam for transcription; BolMaap does not save the audio.
          </p>
          <label className={styles.switch}>
            <input type="checkbox" checked={handsFree} onChange={(e) => onHandsFreeChange(e.target.checked)} />
            <span className={styles.switchTrack} aria-hidden="true" />
            Hands-free — keep listening after each read-back
          </label>
        </div>
      )}

      <Waveform phase={phase} activity={activity} className={styles.wave} />

      <div className={styles.controls}>
        <button type="button" className={styles.side} onClick={onReadBack} disabled={recorded === 0 || phase === 'processing'}>
          <span className={styles.sideIcon}>
            <Volume2 size={20} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <span>Read back</span>
        </button>
        <div className={styles.micControl}>
          <MicButton phase={phase} mode={mode} onPress={onMic} />
          <button
            type="button"
            className={styles.undo}
            onClick={onUndo}
            disabled={!undoAvailable || busy}
            aria-label="Undo last change"
            title={undoAvailable ? 'Undo the last change' : 'Make a change to enable undo'}
          >
            <Undo2 size={14} strokeWidth={1.9} aria-hidden="true" />
            Undo
          </button>
        </div>
        <button
          type="button"
          className={cx(styles.side, styles.save)}
          onClick={onSave}
          disabled={(recorded === 0 && !notesPresent) || phase === 'listening' || phase === 'processing'}
        >
          <span className={styles.sideIcon}>
            <Check size={22} strokeWidth={2} aria-hidden="true" />
          </span>
          <span>Save</span>
        </button>
      </div>

      <p className={styles.hint} aria-live="polite">
        {hintFor(phase, mode, nextPhrase, autoStopAvailable, silencePending)}
      </p>
      <p className={styles.voice}>
        Read-back: {muted ? 'visual only (muted)' : readLanguage === 'hi' ? voiceLabel : support.synthesis ? voiceLabel : 'visual only'}
      </p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
