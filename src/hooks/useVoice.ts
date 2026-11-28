import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { readAloud, unlockSpeechOutput, type VoiceLanguage } from '@/lib/speech'
import type { ReadItem } from '@/lib/session'

export type VoicePhase = 'idle' | 'listening' | 'processing' | 'speaking'
export type InputMode = 'demo' | 'live'

export interface TranscriptResult {
  reply: ReadItem[]
  /** Whether hands-free mode may resume listening after the reply. */
  resume: boolean
}

interface Options {
  mode: InputMode
  muted: boolean
  readLanguage: VoiceLanguage
  handsFree: boolean
  onTranscript: (text: string, source: 'demo' | 'live') => TranscriptResult | null
}

const CAPTURE_ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it in the browser, or use the demo script.',
  notallowederror: 'Microphone access is blocked. Allow it in the browser, or use the demo script.',
  'permission-denied': 'Microphone access is blocked. Allow it in the browser, or use the demo script.',
  'service-not-allowed': 'Microphone access is not available here. Use the demo script instead.',
  notfounderror: 'No microphone was found on this device.',
  notreadableerror: 'The microphone is busy or unavailable. Close other apps using it and try again.',
  securityerror: 'Microphone access requires a secure connection. Open BolMaap over HTTPS or localhost.',
  'audio-capture': 'No microphone was found on this device.',
  'no-speech': 'Nothing was heard. Tap the microphone and speak again.',
  'network-error': 'The transcription service could not be reached. Check your connection and try again.',
  'service-unavailable': 'The transcription service is not configured yet. Use the demo script for now.',
  service_unavailable: 'The transcription service is not available. Check the server setup and try again.',
  service_busy: 'The transcription service is busy. Wait a moment and try again.',
  rate_limited: 'Too many recordings. Wait a moment and try again.',
}

const MAX_RECORDING_MS = 25_000
const AUTO_STOP_SILENCE_MS = 1_400
const SILENCE_HINT_AFTER_MS = 420
const SPEECH_CONFIRM_MS = 120
const VAD_SAMPLE_MS = 80

function createAudioContext(): AudioContext | null {
  const browserWindow = window as Window & { webkitAudioContext?: typeof AudioContext }
  const AudioContextConstructor = window.AudioContext ?? browserWindow.webkitAudioContext
  if (!AudioContextConstructor) return null
  try {
    return new AudioContextConstructor()
  } catch {
    return null
  }
}

function mediaType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined
  return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'].find((type) =>
    MediaRecorder.isTypeSupported(type),
  )
}

function extensionFor(type: string): string {
  if (type.includes('mp4')) return 'm4a'
  if (type.includes('ogg')) return 'ogg'
  return 'webm'
}

/** Orchestrates browser recording → server transcription → read-back. */
export function useVoice(options: Options) {
  const [phase, setPhase] = useState<VoicePhase>('idle')
  const [interim, setInterim] = useState('')
  const [activity, setActivity] = useState(0)
  const [autoStopAvailable, setAutoStopAvailable] = useState(false)
  const [silencePending, setSilencePending] = useState(false)
  const [reading, setReading] = useState<{ items: ReadItem[]; index: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const optionsRef = useRef(options)
  useLayoutEffect(() => {
    optionsRef.current = options
  })
  const timers = useRef<number[]>([])
  const cancelSpeech = useRef<(() => void) | null>(null)
  const startLiveRef = useRef<() => void>(() => {})
  const generation = useRef(0)
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const upload = useRef<AbortController | null>(null)
  const captureTimer = useRef<number | null>(null)
  const silenceDetectionTimer = useRef<number | null>(null)
  const vadContext = useRef<AudioContext | null>(null)
  const failedCapture = useRef(false)

  const stopVad = useCallback(() => {
    if (silenceDetectionTimer.current !== null) window.clearInterval(silenceDetectionTimer.current)
    silenceDetectionTimer.current = null
    const context = vadContext.current
    vadContext.current = null
    if (context && context.state !== 'closed') void context.close().catch(() => {})
    setAutoStopAvailable(false)
    setSilencePending(false)
  }, [])

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }

  const stopAll = useCallback(() => {
    generation.current += 1
    timers.current.forEach(clearTimeout)
    timers.current = []
    if (captureTimer.current !== null) window.clearTimeout(captureTimer.current)
    captureTimer.current = null
    stopVad()
    upload.current?.abort()
    upload.current = null

    const activeRecorder = recorder.current
    if (activeRecorder) {
      activeRecorder.ondataavailable = null
      activeRecorder.onerror = null
      activeRecorder.onstop = null
      try {
        if (activeRecorder.state !== 'inactive') activeRecorder.stop()
      } catch {
        // The device may already have stopped the recording.
      }
    }
    recorder.current = null
    chunks.current = []
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
    cancelSpeech.current?.()
    cancelSpeech.current = null
    setReading(null)
    setInterim('')
    setPhase('idle')
  }, [stopVad])

  const speak = useCallback((items: ReadItem[], resume = false) => {
    if (!optionsRef.current.muted) unlockSpeechOutput()
    cancelSpeech.current?.()
    if (!items.length) {
      setPhase('idle')
      return
    }
    setPhase('speaking')
    setReading({ items, index: 0 })
    cancelSpeech.current = readAloud(items, {
      silent: optionsRef.current.muted,
      language: optionsRef.current.readLanguage,
      onItem: (index) => setReading({ items, index }),
      onUnavailable: () => setError('Hindi audio is unavailable. Check the connection and Sarvam setup; the values remain visible on screen.'),
      onDone: () => {
        cancelSpeech.current = null
        setReading(null)
        setPhase('idle')
        const { mode, handsFree } = optionsRef.current
        if (resume && mode === 'live' && handsFree) later(() => startLiveRef.current(), 350)
      },
    })
  }, [])

  const finalise = useCallback((text: string, source: 'demo' | 'live') => {
    setPhase('processing')
    setInterim(text)
    later(() => {
      const result = optionsRef.current.onTranscript(text, source)
      setInterim('')
      if (!result) {
        setPhase('idle')
        return
      }
      speak(result.reply, result.resume)
    }, 450)
  }, [speak])

  const transcribe = useCallback(async (audio: Blob, run: number) => {
    if (run !== generation.current) return
    const controller = new AbortController()
    upload.current = controller
    setPhase('processing')
    setInterim('')

    try {
      const type = audio.type || 'audio/webm'
      const body = new FormData()
      body.append('audio', audio, `measurement.${extensionFor(type)}`)
      const response = await fetch('/api/speech/transcribe', {
        method: 'POST',
        body,
        signal: controller.signal,
      })
      const payload = (await response.json().catch(() => null)) as
        | { transcript?: string; error?: { code?: string; message?: string } }
        | null
      if (!response.ok) {
        const code = payload?.error?.code ?? 'network-error'
        throw new Error(CAPTURE_ERRORS[code] ?? payload?.error?.message ?? 'The recording could not be transcribed. Try again.')
      }
      const transcript = payload?.transcript?.trim()
      if (!transcript) throw new Error(CAPTURE_ERRORS['no-speech'])
      if (run !== generation.current) return
      setError(null)
      upload.current = null
      setActivity((value) => value + 1)
      finalise(transcript, 'live')
    } catch (cause) {
      if (controller.signal.aborted || run !== generation.current) return
      upload.current = null
      setInterim('')
      setPhase('idle')
      setError(cause instanceof TypeError ? CAPTURE_ERRORS['network-error'] : cause instanceof Error ? cause.message : 'The recording could not be transcribed. Try again.')
    }
  }, [finalise])

  const stopRecording = useCallback((automatic = false) => {
    if (captureTimer.current !== null) window.clearTimeout(captureTimer.current)
    captureTimer.current = null
    if (silenceDetectionTimer.current !== null) window.clearInterval(silenceDetectionTimer.current)
    silenceDetectionTimer.current = null
    if (!automatic) setSilencePending(false)
    const activeRecorder = recorder.current
    if (!activeRecorder || activeRecorder.state === 'inactive') return
    try {
      activeRecorder.stop()
    } catch {
      setError('The microphone stopped unexpectedly. Tap and try again.')
      stopAll()
    }
  }, [stopAll])

  const listenDemo = useCallback(
    (phrase: string) => {
      if (!optionsRef.current.muted) unlockSpeechOutput()
      stopAll()
      setError(null)
      setPhase('listening')
      const words = phrase.split(' ')
      let t = 520
      words.forEach((word, i) => {
        t += 110 + word.length * 36
        later(() => {
          setInterim(words.slice(0, i + 1).join(' '))
          setActivity((value) => value + 1)
        }, t)
      })
      later(() => finalise(phrase, 'demo'), t + 520)
    },
    [finalise, stopAll],
  )

  const startLive = useCallback(async () => {
    stopAll()
    if (!optionsRef.current.muted) unlockSpeechOutput()
    setError(null)
    const run = generation.current

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Audio recording is not supported in this browser. Use the demo script instead.')
      return
    }

    setPhase('listening')
    let pendingStream: MediaStream | null = null
    let pendingAudioContext = createAudioContext()
    if (pendingAudioContext) vadContext.current = pendingAudioContext
    let resumeAudioContext = Promise.resolve(false)
    try {
      if (pendingAudioContext) {
        const contextToResume = pendingAudioContext
        resumeAudioContext = contextToResume.resume().then(() => contextToResume.state === 'running').catch(() => false)
      }
    } catch {
      if (pendingAudioContext && pendingAudioContext.state !== 'closed') void pendingAudioContext.close().catch(() => {})
      pendingAudioContext = null
      vadContext.current = null
    }
    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      pendingStream = audioStream
      if (run !== generation.current) {
        audioStream.getTracks().forEach((track) => track.stop())
        pendingStream = null
        if (pendingAudioContext && pendingAudioContext.state !== 'closed') void pendingAudioContext.close().catch(() => {})
        pendingAudioContext = null
        return
      }
      const preferredType = mediaType()
      const activeRecorder = preferredType ? new MediaRecorder(audioStream, { mimeType: preferredType }) : new MediaRecorder(audioStream)
      pendingStream = null
      stream.current = audioStream
      recorder.current = activeRecorder
      chunks.current = []
      failedCapture.current = false
      activeRecorder.ondataavailable = (event) => {
        if (event.data.size) {
          chunks.current.push(event.data)
          setActivity((value) => value + 1)
        }
      }
      activeRecorder.onerror = () => {
        failedCapture.current = true
        setError('The microphone stopped unexpectedly. Tap and try again.')
        stopRecording()
      }
      activeRecorder.onstop = () => {
        if (captureTimer.current !== null) window.clearTimeout(captureTimer.current)
        captureTimer.current = null
        stopVad()
        recorder.current = null
        stream.current?.getTracks().forEach((track) => track.stop())
        stream.current = null
        if (run !== generation.current) return
        if (failedCapture.current) {
          chunks.current = []
          setPhase('idle')
          return
        }
        const clip = new Blob(chunks.current, { type: activeRecorder.mimeType || preferredType || 'audio/webm' })
        chunks.current = []
        if (!clip.size) {
          setPhase('idle')
          setError(CAPTURE_ERRORS['no-speech'])
          return
        }
        void transcribe(clip, run)
      }

      activeRecorder.start(250)
      captureTimer.current = window.setTimeout(() => {
        stopRecording()
      }, MAX_RECORDING_MS)

      const contextForVad = pendingAudioContext
      if (
        contextForVad &&
        (await resumeAudioContext) &&
        run === generation.current &&
        activeRecorder.state === 'recording'
      ) {
        try {
          const analyser = contextForVad.createAnalyser()
          const silentGain = contextForVad.createGain()
          analyser.fftSize = 512
          analyser.smoothingTimeConstant = 0
          silentGain.gain.value = 0
          contextForVad.createMediaStreamSource(audioStream).connect(analyser)
          analyser.connect(silentGain)
          silentGain.connect(contextForVad.destination)
          vadContext.current = contextForVad
          pendingAudioContext = null
          setAutoStopAvailable(true)

          const samples = new Float32Array(analyser.fftSize)
          let noiseFloor = 0.006
          let speechCandidateAt: number | null = null
          let hasSpeech = false
          let lastVoiceAt = 0
          let silenceShown = false
          silenceDetectionTimer.current = window.setInterval(() => {
            if (run !== generation.current || activeRecorder.state !== 'recording') return

            analyser.getFloatTimeDomainData(samples)
            let squareSum = 0
            for (let i = 0; i < samples.length; i++) squareSum += samples[i] * samples[i]
            const rms = Math.sqrt(squareSum / samples.length)
            const threshold = Math.min(0.075, Math.max(0.01, noiseFloor * 2.5))
            const now = performance.now()

            if (!hasSpeech) {
              if (rms >= threshold) {
                speechCandidateAt ??= now
                if (now - speechCandidateAt >= SPEECH_CONFIRM_MS) {
                  hasSpeech = true
                  lastVoiceAt = now
                  speechCandidateAt = null
                }
              } else {
                speechCandidateAt = null
                noiseFloor = noiseFloor * 0.94 + rms * 0.06
              }
              return
            }

            if (rms >= threshold * 0.68) {
              lastVoiceAt = now
              if (silenceShown) {
                silenceShown = false
                setSilencePending(false)
              }
              return
            }

            const quietFor = now - lastVoiceAt
            if (!silenceShown && quietFor >= SILENCE_HINT_AFTER_MS) {
              silenceShown = true
              setSilencePending(true)
            }
            if (quietFor >= AUTO_STOP_SILENCE_MS) stopRecording(true)
          }, VAD_SAMPLE_MS)
        } catch {
          if (contextForVad.state !== 'closed') void contextForVad.close().catch(() => {})
          if (vadContext.current === contextForVad) vadContext.current = null
          pendingAudioContext = null
        }
      }
      if (pendingAudioContext) {
        if (pendingAudioContext.state !== 'closed') void pendingAudioContext.close().catch(() => {})
        pendingAudioContext = null
      }
    } catch (cause) {
      pendingStream?.getTracks().forEach((track) => track.stop())
      if (pendingAudioContext && pendingAudioContext.state !== 'closed') void pendingAudioContext.close().catch(() => {})
      pendingAudioContext = null
      stopVad()
      if (run !== generation.current) return
      setPhase('idle')
      const name = cause instanceof DOMException ? cause.name.toLowerCase() : ''
      setError(CAPTURE_ERRORS[name] ?? 'Could not start the microphone. Check browser permission and try again.')
    }
  }, [stopAll, stopRecording, stopVad, transcribe])

  useLayoutEffect(() => {
    startLiveRef.current = () => void startLive()
  }, [startLive])

  /** Primary mic control: start, stop, or interrupt depending on phase. */
  const toggle = useCallback(
    (demoPhrase?: string) => {
      if (phase === 'idle') {
        if (optionsRef.current.mode === 'demo') {
          if (demoPhrase) listenDemo(demoPhrase)
        } else void startLive()
        return
      }
      if (phase === 'listening') {
        if (optionsRef.current.mode === 'live') stopRecording()
        else stopAll()
        return
      }
      if (phase === 'speaking') stopAll()
    },
    [phase, listenDemo, startLive, stopRecording, stopAll],
  )

  // Switching input source always returns to a calm idle state.
  useEffect(() => {
    stopAll()
  }, [options.mode, stopAll])

  useEffect(() => stopAll, [stopAll])

  return {
    phase,
    interim,
    activity,
    autoStopAvailable,
    silencePending,
    reading,
    error,
    clearError: () => setError(null),
    toggle,
    listenDemo,
    speak,
    stopAll,
  }
}
