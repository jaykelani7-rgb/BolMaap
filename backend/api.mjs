import { isIP } from 'node:net'

const SARVAM_URL = 'https://api.sarvam.ai/speech-to-text'
const SARVAM_TTS_URL = 'https://api.sarvam.ai/text-to-speech'
const MAX_REQUEST_BYTES = 12 * 1024 * 1024
const MAX_AUDIO_BYTES = 10 * 1024 * 1024
const RATE_LIMIT_CAPACITY = 12
const RATE_LIMIT_REFILL_PER_MS = 45 / 60_000
const MAX_IN_FLIGHT = 8

const ALLOWED_AUDIO_TYPES = new Set([
  'audio/aac',
  'audio/flac',
  'audio/mp4',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
])

const KEYTERMS = [
  'bust', 'burst', 'chest', 'chhati', 'chati', 'chaati', 'seena',
  'waist', 'waste', 'kamar', 'kammar',
  'hip', 'hips', 'kulha', 'kulhe',
  'shoulder', 'kandha', 'kandhe',
  'sleeve', 'slive', 'baanh', 'banh', 'aasteen', 'asteen',
  'blouse length', 'length', 'lambai',
  'armhole', 'arm hole', 'bagal', 'baghal', 'inches',
]

class HttpError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

const clients = new Map()
let requestsInFlight = 0

function json(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

function rejectCrossSite(req) {
  const fetchSite = req.headers['sec-fetch-site']
  if (fetchSite === 'cross-site') throw new HttpError(403, 'origin_not_allowed', 'This request is not allowed.')

  const origin = req.headers.origin
  if (typeof origin !== 'string') throw new HttpError(403, 'origin_required', 'Reload BolMaap and try again.')
  let originHost
  try {
    originHost = new URL(origin).host
  } catch {
    throw new HttpError(403, 'origin_not_allowed', 'This request is not allowed.')
  }
  if (!req.headers.host || originHost !== req.headers.host) {
    throw new HttpError(403, 'origin_not_allowed', 'This request is not allowed.')
  }
}

function checkRateLimit(req) {
  const now = Date.now()
  const forwardedFor = process.env.TRUST_PROXY === '1' ? req.headers['x-forwarded-for'] : undefined
  const forwardedClient = typeof forwardedFor === 'string' ? forwardedFor.split(',')[0].trim() : ''
  const key = forwardedClient && isIP(forwardedClient) ? forwardedClient : req.socket.remoteAddress ?? 'unknown'
  const current = clients.get(key)
  if (!current) {
    clients.set(key, { tokens: RATE_LIMIT_CAPACITY - 1, updatedAt: now })
    if (clients.size > 2_000) {
      for (const [address, entry] of clients) {
        if (now - entry.updatedAt >= 60_000) clients.delete(address)
      }
    }
    return
  }
  current.tokens = Math.min(RATE_LIMIT_CAPACITY, current.tokens + (now - current.updatedAt) * RATE_LIMIT_REFILL_PER_MS)
  current.updatedAt = now
  if (current.tokens < 1) {
    throw new HttpError(429, 'rate_limited', 'Too many recordings. Wait a moment and try again.')
  }
  current.tokens -= 1
}

async function readBody(req) {
  const declaredLength = Number(req.headers['content-length'] ?? 0)
  if (declaredLength > MAX_REQUEST_BYTES) {
    req.resume()
    throw new HttpError(413, 'recording_too_large', 'This recording is too large. Keep it under 25 seconds and try again.')
  }

  const chunks = []
  let size = 0
  let tooLarge = false
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_REQUEST_BYTES) {
      tooLarge = true
      chunks.length = 0
      continue
    }
    if (!tooLarge) chunks.push(chunk)
  }
  if (tooLarge) throw new HttpError(413, 'recording_too_large', 'This recording is too large. Keep it under 25 seconds and try again.')
  return Buffer.concat(chunks, size)
}

function validateContentType(contentType) {
  if (!contentType?.toLowerCase().startsWith('multipart/form-data;')) {
    throw new HttpError(415, 'invalid_audio', 'The recording could not be read. Tap the microphone and try again.')
  }
}

async function readAudio(req) {
  validateContentType(req.headers['content-type'])
  const body = await readBody(req)
  if (!body.length) throw new HttpError(400, 'invalid_audio', 'The recording was empty. Tap and speak again.')

  let form
  try {
    const request = new Request('http://bolmaap.local/api/speech/transcribe', {
      method: 'POST',
      headers: { 'content-type': req.headers['content-type'] },
      body,
    })
    form = await request.formData()
  } catch {
    throw new HttpError(400, 'invalid_audio', 'The recording could not be read. Tap and try again.')
  }

  const file = form.get('audio')
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
    throw new HttpError(400, 'invalid_audio', 'The recording could not be read. Tap and try again.')
  }
  if (!file.size || file.size > MAX_AUDIO_BYTES) {
    throw new HttpError(file.size ? 413 : 400, file.size ? 'recording_too_large' : 'invalid_audio', file.size ? 'This recording is too large. Keep it under 25 seconds and try again.' : 'The recording was empty. Tap and speak again.')
  }

  const mime = (file.type || '').split(';', 1)[0].trim().toLowerCase()
  if (!ALLOWED_AUDIO_TYPES.has(mime)) {
    throw new HttpError(415, 'unsupported_audio', 'This browser recording format is not supported. Try another browser.')
  }
  return { bytes: Buffer.from(await file.arrayBuffer()), mime, name: file.name || 'measurement-audio' }
}

function upstreamError(status) {
  if (status === 400 || status === 415) {
    return new HttpError(422, 'invalid_audio', 'Sarvam could not read that clip. Speak clearly and try again.')
  }
  if (status === 403) return new HttpError(503, 'service_unavailable', 'Speech transcription is not available. Check the server API key.')
  if (status === 429) return new HttpError(503, 'service_unavailable', 'Speech transcription is busy. Wait a moment and try again.')
  return new HttpError(503, 'service_unavailable', 'Speech transcription is temporarily unavailable. Try again shortly.')
}

async function transcribe(req, res) {
  rejectCrossSite(req)
  checkRateLimit(req)

  const apiKey = process.env.SARVAM_API_KEY?.trim()
  if (!apiKey) {
    req.resume()
    throw new HttpError(503, 'service_unavailable', 'Speech transcription is not configured yet. Use the demo script for now.')
  }
  if (requestsInFlight >= MAX_IN_FLIGHT) {
    req.resume()
    throw new HttpError(503, 'service_busy', 'Speech transcription is busy. Wait a moment and try again.')
  }

  requestsInFlight += 1
  try {
    const { bytes, mime, name } = await readAudio(req)
    const audioForm = new FormData()
    audioForm.append('file', new Blob([bytes], { type: mime }), name)
    audioForm.set('model', 'saaras:v4')
    audioForm.set('mode', 'translit')
    audioForm.set('language_code', 'unknown')
    audioForm.set('keyterms', JSON.stringify(KEYTERMS))

    const caller = new AbortController()
    const abortForDisconnect = () => {
      if (!res.writableEnded) caller.abort()
    }
    req.once('aborted', abortForDisconnect)
    res.once('close', abortForDisconnect)
    let response
    try {
      response = await fetch(SARVAM_URL, {
        method: 'POST',
        headers: { 'api-subscription-key': apiKey },
        body: audioForm,
        signal: AbortSignal.any([caller.signal, AbortSignal.timeout(45_000)]),
      })
    } catch (cause) {
      if (caller.signal.aborted) return
      throw new HttpError(503, 'service_unavailable', cause?.name === 'TimeoutError'
        ? 'Speech transcription took too long. Try again with a shorter clip.'
        : 'Speech transcription could not be reached. Check your connection and try again.')
    } finally {
      req.removeListener('aborted', abortForDisconnect)
      res.removeListener('close', abortForDisconnect)
    }

    if (!response.ok) {
      // Consume the small provider response without logging it or exposing it to the browser.
      await response.body?.cancel().catch(() => {})
      throw upstreamError(response.status)
    }

    let result
    try {
      result = await response.json()
    } catch {
      throw new HttpError(502, 'invalid_upstream_response', 'Speech transcription returned an unreadable response. Try again.')
    }
    const transcript = typeof result.transcript === 'string' ? result.transcript.trim() : ''
    if (!transcript) throw new HttpError(422, 'no-speech', 'Nothing was heard. Tap the microphone and speak again.')

    json(res, 200, {
      transcript,
      languageCode: typeof result.language_code === 'string' ? result.language_code : null,
      requestId: typeof result.request_id === 'string' ? result.request_id : null,
    })
  } finally {
    requestsInFlight -= 1
  }
}

async function synthesizeHindi(req, res) {
  rejectCrossSite(req)
  checkRateLimit(req)

  const apiKey = process.env.SARVAM_API_KEY?.trim()
  if (!apiKey) {
    req.resume()
    throw new HttpError(503, 'service_unavailable', 'Hindi read-back is not configured yet.')
  }
  if (requestsInFlight >= MAX_IN_FLIGHT) {
    req.resume()
    throw new HttpError(503, 'service_busy', 'Hindi read-back is busy. Try again shortly.')
  }

  requestsInFlight += 1
  try {
    if (!req.headers['content-type']?.toLowerCase().startsWith('application/json')) {
      throw new HttpError(415, 'invalid_text', 'Hindi read-back text was not accepted.')
    }
    let payload
    try {
      payload = JSON.parse((await readBody(req)).toString('utf8'))
    } catch (cause) {
      if (cause instanceof HttpError) throw cause
      throw new HttpError(400, 'invalid_text', 'Hindi read-back text was not accepted.')
    }
    const text = typeof payload?.text === 'string' ? payload.text.trim() : ''
    if (!text || text.length > 2_500) {
      throw new HttpError(400, 'invalid_text', 'Hindi read-back must contain between 1 and 2,500 characters.')
    }

    const caller = new AbortController()
    const abortForDisconnect = () => {
      if (!res.writableEnded) caller.abort()
    }
    req.once('aborted', abortForDisconnect)
    res.once('close', abortForDisconnect)
    let response
    try {
      response = await fetch(SARVAM_TTS_URL, {
        method: 'POST',
        headers: {
          'api-subscription-key': apiKey,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          text,
          model: 'bulbul:v4-flash',
          speaker: 'ritu_hi_customer',
          language_code: 'hi-IN',
          enable_preprocessing: true,
          output_audio_codec: 'wav',
        }),
        signal: AbortSignal.any([caller.signal, AbortSignal.timeout(45_000)]),
      })
    } catch (cause) {
      if (caller.signal.aborted) return
      throw new HttpError(503, 'speech_unavailable', cause?.name === 'TimeoutError'
        ? 'Hindi read-back took too long. Try again.'
        : 'Hindi read-back could not be reached. Check your connection and try again.')
    } finally {
      req.removeListener('aborted', abortForDisconnect)
      res.removeListener('close', abortForDisconnect)
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      throw new HttpError(503, 'speech_unavailable', response.status === 429
        ? 'Hindi read-back is busy. Try again shortly.'
        : 'Hindi read-back is temporarily unavailable.')
    }

    let result
    try {
      result = await response.json()
    } catch {
      throw new HttpError(502, 'invalid_upstream_response', 'Hindi read-back returned an unreadable response.')
    }
    const encoded = result?.audios?.[0]
    if (typeof encoded !== 'string' || !encoded.length || encoded.length > 15_000_000) {
      throw new HttpError(502, 'invalid_upstream_response', 'Hindi read-back returned an unreadable response.')
    }
    const audio = Buffer.from(encoded, 'base64')
    if (audio.length < 44 || audio.length > 10 * 1024 * 1024 || audio.toString('ascii', 0, 4) !== 'RIFF') {
      throw new HttpError(502, 'invalid_upstream_response', 'Hindi read-back returned an invalid audio clip.')
    }
    res.statusCode = 200
    res.setHeader('Content-Type', 'audio/wav')
    res.setHeader('Content-Length', audio.length)
    res.setHeader('Cache-Control', 'no-store')
    res.end(audio)
  } finally {
    requestsInFlight -= 1
  }
}

export function createApiHandler() {
  return (req, res, next) => {
    const pathname = new URL(req.url ?? '/', 'http://bolmaap.local').pathname
    if (pathname === '/api/health' && req.method === 'GET') {
      const configured = Boolean(process.env.SARVAM_API_KEY?.trim())
      json(res, 200, { ok: true, speechToText: configured, textToSpeech: configured })
      return
    }
    if (pathname === '/api/speech/transcribe' && req.method === 'POST') {
      void transcribe(req, res).catch((cause) => {
        if (res.writableEnded || res.destroyed) return
        if (!req.readableEnded && !req.destroyed) req.resume()
        if (cause instanceof HttpError) {
          json(res, cause.status, { error: { code: cause.code, message: cause.message } })
          return
        }
        // Do not log recordings, transcripts, API keys, or provider response bodies.
        console.error('Speech transcription request failed')
        json(res, 500, { error: { code: 'internal_error', message: 'Something went wrong. Please try again.' } })
      })
      return
    }
    if (pathname === '/api/speech/synthesize-hi' && req.method === 'POST') {
      void synthesizeHindi(req, res).catch((cause) => {
        if (res.writableEnded || res.destroyed) return
        if (!req.readableEnded && !req.destroyed) req.resume()
        if (cause instanceof HttpError) {
          json(res, cause.status, { error: { code: cause.code, message: cause.message } })
          return
        }
        // Never log read-back text, generated audio, API keys, or provider response bodies.
        console.error('Hindi read-back request failed')
        json(res, 500, { error: { code: 'internal_error', message: 'Hindi read-back failed. Please try again.' } })
      })
      return
    }
    if (pathname.startsWith('/api/')) {
      json(res, 404, { error: { code: 'not_found', message: 'This endpoint was not found.' } })
      return
    }
    next?.()
  }
}
