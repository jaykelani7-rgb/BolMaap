import { AudioLines, Mic, Square, Volume2 } from 'lucide-react'
import type { InputMode, VoicePhase } from '@/hooks/useVoice'
import { cx } from '@/lib/palette'
import styles from './MicButton.module.css'

interface Props {
  phase: VoicePhase
  mode: InputMode
  disabled?: boolean
  onPress: () => void
}

const TICKS = Array.from({ length: 72 }, (_, i) => i)

const LABELS: Record<VoicePhase, string> = {
  idle: 'Start listening',
  listening: 'Stop listening',
  processing: 'Understanding measurements',
  speaking: 'Stop read-back',
}

/** The primary voice control: a tape-measure housing with a graduated dial. */
export function MicButton({ phase, mode, disabled, onPress }: Props) {
  const label = mode === 'demo' && phase === 'idle' ? 'Play next demo phrase' : LABELS[phase]
  return (
    <button
      type="button"
      className={cx(styles.mic, styles[phase])}
      onClick={onPress}
      disabled={disabled || phase === 'processing'}
      aria-label={label}
      aria-pressed={phase === 'listening'}
    >
      <svg className={styles.dial} viewBox="0 0 120 120" aria-hidden="true">
        {TICKS.map((i) => {
          const major = i % 6 === 0
          const a = (i / TICKS.length) * Math.PI * 2
          const r1 = 58
          const r2 = major ? 51 : 54.5
          return (
            <line
              key={i}
              x1={60 + Math.sin(a) * r1}
              y1={60 - Math.cos(a) * r1}
              x2={60 + Math.sin(a) * r2}
              y2={60 - Math.cos(a) * r2}
              className={major ? styles.major : undefined}
            />
          )
        })}
      </svg>
      <span className={styles.pulse} aria-hidden="true" />
      <span className={styles.pulse2} aria-hidden="true" />
      <span className={styles.core}>
        {phase === 'idle' && <Mic size={30} strokeWidth={1.75} />}
        {phase === 'listening' && <Square size={22} strokeWidth={0} fill="currentColor" className={styles.stop} />}
        {phase === 'processing' && <AudioLines size={28} strokeWidth={1.75} />}
        {phase === 'speaking' && <Volume2 size={28} strokeWidth={1.75} />}
      </span>
    </button>
  )
}
