# Speech transcription service

BolMaap records a short clip in the browser, then sends it to this same-origin Node service when the tailor taps **Stop**. The service forwards the clip to Sarvam Saaras v4, returns the transcript, and discards the audio from memory. It does not store recordings or transcript logs.

The provider API key stays on the server in `SARVAM_API_KEY`. Transcription uses `translit` output so Hindi speech is returned in Latin script for the existing Hinglish measurement parser. Measurement vocabulary is supplied as keyterms. Hindi read-back uses Sarvam Bulbul v4 Flash and one synthesized audio clip per response; English read-back uses the browser voice. The chosen language is remembered in the browser. Saving an order remains a separate user action.

## Local development

1. Copy `.env.example` to `.env` and put your Sarvam key in `SARVAM_API_KEY`.
2. Run `pnpm dev` from this folder.
3. Open the Vite app over `localhost` and grant microphone access. The live-mic control stays unavailable until the server reports a configured key.

The Vite development and preview servers mount the same API handler used in production. If the dev server was already running when this code was added, restart it once so it loads the middleware.

## Production

Build and run the combined app with:

```sh
pnpm build
pnpm start
```

Set `SARVAM_API_KEY` as a private environment variable in the hosting platform. `PORT` is read from the host when provided. Serve the app over HTTPS so browsers allow microphone access.

## Limits and protections

- Browser recordings stop at 25 seconds, below Sarvam's 30-second synchronous endpoint limit.
- The API accepts only supported audio MIME types and caps the audio at 10 MiB (12 MiB including multipart overhead).
- Same-origin checks, a token-bucket limit averaging 45 requests per minute (12-request burst), an eight-request concurrency cap, and a 45-second provider timeout protect the endpoint and provider account.
- The rate limiter is in-memory and applies per server instance. When deployed behind a trusted proxy that overwrites `X-Forwarded-For`, set `TRUST_PROXY=1` to use the client address from that header. For a multi-instance public deployment, add shared edge or Redis rate limiting and user authentication before exposing it broadly.
- The health endpoint reports whether a key is configured, not whether Sarvam has validated the key or has remaining credits.
- Hindi speech output is sent to Sarvam as text and returned as audio. BolMaap does not store the generated audio or read-back text.
- Audio is sent to Sarvam to produce the transcript. Review Sarvam's current data handling terms before using real customer recordings.
