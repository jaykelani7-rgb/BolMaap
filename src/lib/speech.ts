import type { ReadItem } from './session'

/**
 * Browser speech output and recording capability. Read-back degrades gracefully:
 * when synthesis is missing or blocked, the interface simulates it visually.
 */

export interface SpeechSupport {
  synthesis: boolean
  recognition: boolean
}

export function getSpeechSupport(): SpeechSupport {
  return {
    synthesis: typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window,
    recognition:
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined',
  }
}

export type VoiceLanguage = 'hi' | 'en'
const READ_LANGUAGE_KEY = 'bolmaap.read-back-language'

let speechOutputContext: AudioContext | null = null

/** Unlock audio output during the user's tap, before a speech request takes time. */
export function unlockSpeechOutput(): void {
  if (typeof window === 'undefined') return
  const browserWindow = window as Window & { webkitAudioContext?: typeof AudioContext }
  const AudioContextConstructor = window.AudioContext ?? browserWindow.webkitAudioContext
  if (!AudioContextConstructor) return

  try {
    if (!speechOutputContext || speechOutputContext.state === 'closed') {
      speechOutputContext = new AudioContextConstructor()
    }
    const silentBuffer = speechOutputContext.createBuffer(1, 1, speechOutputContext.sampleRate)
    const unlockSource = speechOutputContext.createBufferSource()
    unlockSource.buffer = silentBuffer
    unlockSource.connect(speechOutputContext.destination)
    unlockSource.start()
    if (speechOutputContext.state !== 'running') void speechOutputContext.resume().catch(() => {})
  } catch {
    // The HTML audio element and device voice remain available as fallbacks.
  }
}

function getSpeechOutputContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (speechOutputContext?.state === 'closed') speechOutputContext = null
  if (speechOutputContext) return speechOutputContext

  const browserWindow = window as Window & { webkitAudioContext?: typeof AudioContext }
  const AudioContextConstructor = window.AudioContext ?? browserWindow.webkitAudioContext
  if (!AudioContextConstructor) return null
  try {
    speechOutputContext = new AudioContextConstructor()
    return speechOutputContext
  } catch {
    return null
  }
}

export function getReadLanguagePreference(): VoiceLanguage {
  try {
    return window.localStorage.getItem(READ_LANGUAGE_KEY) === 'en' ? 'en' : 'hi'
  } catch {
    return 'hi'
  }
}

export function saveReadLanguagePreference(language: VoiceLanguage): void {
  try {
    window.localStorage.setItem(READ_LANGUAGE_KEY, language)
  } catch {
    // Read-back still works when browser storage is unavailable.
  }
}

export interface VoiceChoice {
  voice: SpeechSynthesisVoice | null
  language: VoiceLanguage
  label: string
}

export function pickVoice(preferredLanguage?: VoiceLanguage): VoiceChoice {
  if (!getSpeechSupport().synthesis) return { voice: null, language: 'en', label: 'Visual read-back' }
  const voices = window.speechSynthesis.getVoices()
  const hindi = voices.find((v) => v.lang.toLowerCase().replace('_', '-').startsWith('hi'))
  if (preferredLanguage === 'hi') return { voice: hindi ?? null, language: 'hi', label: hindi ? 'Hindi voice' : 'Hindi voice unavailable' }
  const indianEnglish = voices.find((v) => v.lang.toLowerCase().replace('_', '-') === 'en-in')
  const english = indianEnglish ?? voices.find((v) => v.lang.toLowerCase().startsWith('en')) ?? null
  if (preferredLanguage === 'en') return { voice: english, language: 'en', label: indianEnglish ? 'English (India) voice' : 'English voice' }
  if (hindi) return { voice: hindi, language: 'hi', label: 'Hindi voice' }
  return { voice: english, language: 'en', label: indianEnglish ? 'English (India) voice' : 'English voice' }
}

/** Voices load asynchronously in Chromium; ask early so the first read-back has one. */
export function primeVoices(onChange?: () => void): () => void {
  if (!getSpeechSupport().synthesis) return () => {}
  const synth = window.speechSynthesis
  synth.getVoices()
  const handler = () => onChange?.()
  synth.addEventListener?.('voiceschanged', handler)
  return () => synth.removeEventListener?.('voiceschanged', handler)
}

function estimateMs(item: ReadItem): number {
  return 520 + item.text.length * 52
}

export interface ReadOptions {
  silent: boolean
  language?: VoiceLanguage
  onItem: (index: number) => void
  onDone: () => void
  onUnavailable?: () => void
}

function simulateRead(items: ReadItem[], options: ReadOptions): () => void {
  let cancelled = false
  const timers: number[] = []
  let t = 0
  for (let i = 0; i < items.length; i++) {
    const index = i
    timers.push(window.setTimeout(() => !cancelled && options.onItem(index), t))
    t += estimateMs(items[i]) * (options.silent ? 0.7 : 1)
  }
  timers.push(window.setTimeout(() => !cancelled && options.onDone(), t))
  return () => {
    cancelled = true
    timers.forEach(clearTimeout)
  }
}

/** Browser speech fallback. */
function readInBrowser(items: ReadItem[], options: ReadOptions, language: VoiceLanguage): () => void {
  let cancelled = false
  let finished = false
  let fellBack = false
  let started = -1
  const timers: number[] = []

  const finish = () => {
    if (finished || cancelled) return
    finished = true
    timers.forEach(clearTimeout)
    options.onDone()
  }

  const simulate = (from: number) => {
    let t = 0
    for (let i = from; i < items.length; i++) {
      const index = i
      timers.push(window.setTimeout(() => !cancelled && options.onItem(index), t))
      t += estimateMs(items[i]) * (options.silent ? 0.7 : 1)
    }
    timers.push(window.setTimeout(finish, t))
  }

  const cancel = () => {
    cancelled = true
    timers.forEach(clearTimeout)
    if (getSpeechSupport().synthesis && !options.silent) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        // ignore
      }
    }
  }

  if (!items.length) {
    timers.push(window.setTimeout(finish, 0))
    return cancel
  }

  if (options.silent || !getSpeechSupport().synthesis) {
    simulate(0)
    return cancel
  }

  const synth = window.speechSynthesis
  const fallBack = (from: number) => {
    if (fellBack || cancelled || finished) return
    fellBack = true
    synth.cancel()
    simulate(from)
  }

  synth.cancel()
  const { voice } = pickVoice(language)
  if (language === 'hi' && !voice) {
    options.onUnavailable?.()
    simulate(0)
    return cancel
  }
  items.forEach((item, i) => {
    const utterance = new SpeechSynthesisUtterance(language === 'hi' ? item.hi : item.en)
    if (voice) utterance.voice = voice
    utterance.lang = voice?.lang ?? (language === 'hi' ? 'hi-IN' : 'en-IN')
    utterance.rate = 0.96
    utterance.onstart = () => {
      if (cancelled || fellBack) return
      started = i
      options.onItem(i)
    }
    utterance.onend = () => {
      if (cancelled || fellBack) return
      if (i === items.length - 1) finish()
    }
    utterance.onerror = (event) => {
      if (cancelled || fellBack) return
      if (event.error === 'interrupted' || event.error === 'canceled') return
      fallBack(Math.max(started + 1, 0))
    }
    synth.speak(utterance)
  })

  // Speech can be silently blocked (no voices, autoplay policy). Fall back visually.
  timers.push(window.setTimeout(() => started === -1 && fallBack(0), 1800))
  const ceiling = items.reduce((sum, item) => sum + estimateMs(item) * 2.2, 4000)
  timers.push(
    window.setTimeout(() => {
      if (!fellBack) {
        synth.cancel()
        finish()
      }
    }, ceiling),
  )

  return cancel
}

function readHindiWithSarvam(items: ReadItem[], options: ReadOptions): () => void {
  let cancelled = false
  let finished = false
  let fallbackStarted = false
  let fallbackCancel: (() => void) | null = null
  let audio: HTMLAudioElement | null = null
  let audioSource: AudioBufferSourceNode | null = null
  let progressTimer: number | null = null
  let audioUrl: string | null = null
  const controller = new AbortController()
  let lastItem = -1

  const stopAudio = () => {
    if (progressTimer !== null) window.clearInterval(progressTimer)
    progressTimer = null
    const source = audioSource
    audioSource = null
    if (source) {
      source.onended = null
      try {
        source.stop()
      } catch {
        // The clip may have ended already.
      }
      source.disconnect()
    }
    audio?.pause()
    if (audio) audio.src = ''
    audio = null
    if (audioUrl) URL.revokeObjectURL(audioUrl)
    audioUrl = null
  }

  const finish = () => {
    if (cancelled || finished) return
    finished = true
    stopAudio()
    options.onDone()
  }

  const startFallback = () => {
    if (cancelled || finished || fallbackStarted) return
    fallbackStarted = true
    controller.abort()
    stopAudio()
    const hindi = pickVoice('hi')
    if (getSpeechSupport().synthesis && hindi.voice) {
      fallbackCancel = readInBrowser(items, { ...options, language: 'hi', onDone: finish }, 'hi')
      return
    }
    options.onUnavailable?.()
    fallbackCancel = simulateRead(items, { ...options, onDone: finish })
  }

  const text = items.map((item) => item.hi).join('। ')
  void fetch('/api/speech/synthesize-hi', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
    signal: controller.signal,
  })
    .then(async (response) => {
      if (!response.ok) throw new Error('Hindi speech service unavailable')
      const blob = await response.blob()
      if (!blob.size) throw new Error('Hindi speech response was empty')
      if (cancelled) return
      const context = getSpeechOutputContext()
      if (context) {
        if (context.state !== 'running') await context.resume()
        if (context.state !== 'running') throw new Error('Hindi audio output is unavailable')
        const buffer = await context.decodeAudioData(await blob.arrayBuffer())
        if (cancelled) return
        const source = context.createBufferSource()
        source.buffer = buffer
        source.connect(context.destination)
        audioSource = source
        source.onended = finish
        const startedAt = context.currentTime
        const totalWeight = items.reduce((sum, item) => sum + Math.max(item.hi.length, 1), 0)
        options.onItem(0)
        source.start()
        progressTimer = window.setInterval(() => {
          if (!audioSource || !buffer.duration) return
          const progress = Math.min(1, Math.max(0, (context.currentTime - startedAt) / buffer.duration)) * totalWeight
          let edge = 0
          for (let i = 0; i < items.length; i++) {
            edge += Math.max(items[i].hi.length, 1)
            if (progress < edge) {
              if (i !== lastItem) {
                lastItem = i
                options.onItem(i)
              }
              break
            }
          }
        }, 100)
        return
      }

      audioUrl = URL.createObjectURL(blob)
      audio = new Audio(audioUrl)
      audio.preload = 'auto'
      audio.onplaying = () => options.onItem(0)
      audio.onended = finish
      audio.onerror = startFallback
      await audio.play()
    })
    .catch(() => startFallback())

  return () => {
    cancelled = true
    controller.abort()
    fallbackCancel?.()
    stopAudio()
  }
}

/** Reads items aloud in the chosen language, reporting progress. */
export function readAloud(items: ReadItem[], options: ReadOptions): () => void {
  if (!items.length) {
    const timer = window.setTimeout(options.onDone, 0)
    return () => window.clearTimeout(timer)
  }
  if (!options.silent && options.language === 'hi') return readHindiWithSarvam(items, options)
  return readInBrowser(items, options, options.language ?? pickVoice().language)
}
