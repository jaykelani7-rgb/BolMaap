import { useEffect, useRef } from 'react'
import type { VoicePhase } from '@/hooks/useVoice'
import { cx, palette } from '@/lib/palette'
import styles from './Waveform.module.css'

interface Props {
  phase: VoicePhase
  /** Increments whenever speech activity is detected; each bump lifts the wave. */
  activity: number
  className?: string
}

/**
 * A measuring tape that listens. At rest it is a ruler of ticks; while listening
 * the ticks rise with speech, while processing a cursor scans along it, and while
 * speaking it breathes outward from the centre.
 */
export function Waveform({ phase, activity, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const state = useRef({ phase, energy: 0, amp: 0, t: 0, kick: () => {} })

  useEffect(() => {
    state.current.phase = phase
    state.current.kick()
  }, [phase])

  useEffect(() => {
    if (activity === 0) return
    state.current.energy = Math.min(1, state.current.energy + 0.6)
    state.current.kick()
  }, [activity])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = 0
    let height = 0
    let raf = 0
    let last = performance.now()

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      width = rect.width
      height = rect.height
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      draw(performance.now(), true)
    }

    const draw = (now: number, once = false) => {
      const s = state.current
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      s.t += reduceMotion ? 0 : dt

      if (s.phase === 'listening') s.energy = Math.max(0.28, s.energy * 0.955)
      else s.energy *= 0.9
      const target =
        s.phase === 'listening' ? 0.3 + s.energy * 0.7 : s.phase === 'speaking' ? 0.62 : s.phase === 'processing' ? 0.55 : 0
      s.amp += (target - s.amp) * (reduceMotion ? 1 : 0.1)

      ctx.clearRect(0, 0, width, height)
      const gap = width < 420 ? 6 : 7
      const count = Math.max(10, Math.floor((width - 8) / gap))
      const x0 = (width - (count - 1) * gap) / 2
      const baseline = height - 13
      const room = baseline - 4
      const centre = (count - 1) / 2
      const scanPos = ((s.t * 0.75) % 1.3) - 0.15

      for (let i = 0; i < count; i++) {
        const u = i / (count - 1)
        const major = i % 10 === 0
        const mid = i % 5 === 0
        const rest = major ? 13 : mid ? 9 : 5
        let lift = 0
        if (s.phase === 'listening' || (s.phase === 'idle' && s.amp > 0.01)) {
          const envelope = Math.pow(Math.sin(Math.PI * u), 0.9)
          const wave =
            (Math.sin(i * 0.42 + s.t * 6.4) * 0.5 + 0.5) * (Math.sin(i * 0.17 - s.t * 2.9) * 0.5 + 0.5) +
            0.18 * Math.sin(i * 1.7 + s.t * 11)
          lift = s.amp * envelope * Math.max(0, wave) * (room - rest)
        } else if (s.phase === 'speaking') {
          const d = Math.abs(i - centre) / centre
          const pulse = Math.sin(s.t * 6.5 - d * 8) * 0.5 + 0.5
          lift = s.amp * Math.pow(1 - d, 1.4) * pulse * (room - rest)
        } else if (s.phase === 'processing') {
          const spot = Math.exp(-Math.pow(u - scanPos, 2) / 0.0035)
          lift = s.amp * spot * (room - rest) * 0.8
        }

        const h = rest + lift
        const x = Math.round(x0 + i * gap)
        const active = lift > 2
        if (s.phase === 'speaking' && active) ctx.fillStyle = palette.sage
        else if (active) ctx.fillStyle = palette.tape
        else ctx.fillStyle = major ? 'rgba(245,241,232,0.62)' : 'rgba(245,241,232,0.32)'
        ctx.fillRect(x, baseline - h, major ? 1.5 : 1, h)

        if (major) {
          ctx.fillStyle = 'rgba(245,241,232,0.42)'
          ctx.font = '9px "Fragment Mono", ui-monospace, monospace'
          ctx.fillText(String(i / 10), x + 3, baseline + 10)
        }
      }

      // Baseline of the tape.
      ctx.fillStyle = 'rgba(245,241,232,0.2)'
      ctx.fillRect(x0, baseline, (count - 1) * gap + 1, 1)

      // The reading needle — sits at the centre, or follows the processing cursor.
      if (s.phase !== 'idle') {
        const nx = s.phase === 'processing' ? x0 + Math.min(1, Math.max(0, scanPos)) * (count - 1) * gap : width / 2
        ctx.fillStyle = palette.vermilion
        ctx.fillRect(Math.round(nx), 2, 1.5, baseline - 2)
        ctx.beginPath()
        ctx.arc(Math.round(nx) + 0.75, 3, 2.5, 0, Math.PI * 2)
        ctx.fill()
      }

      const settled = s.phase === 'idle' && s.amp < 0.005
      if (once) return
      if (settled || reduceMotion) {
        raf = 0
        return
      }
      raf = requestAnimationFrame((n) => draw(n))
    }

    state.current.kick = () => {
      if (raf) return
      last = performance.now()
      raf = requestAnimationFrame((n) => draw(n))
    }

    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    state.current.kick()

    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf)
      raf = 0
      state.current.kick = () => {}
    }
  }, [])

  return <canvas ref={canvasRef} className={cx(styles.wave, className)} aria-hidden="true" />
}
