# BolMaap — बोल·माप

**A voice-first fitting assistant for neighbourhood tailors.** BolMaap helps a tailor capture blouse measurements while keeping a hand on the tape: speak in Hinglish, review the values, correct anything that was misheard, then save the fitting to a local order ledger.

**Live demo:** [bolmaap.onrender.com](https://bolmaap.onrender.com/)

BolMaap is a mobile-first prototype. It currently focuses on blouse fittings and a seven-point measurement set.

## Features

- **Live Hinglish dictation:** record a short voice clip and transcribe it with Sarvam Saaras v4. Silence detection stops a turn after a brief pause when supported; clips are capped at 25 seconds. Optional hands-free mode can resume listening after read-back.
- **Tailoring number phrases:** parse common romanized Hindi and English number words through 50, numeric input and quarter-inch expressions such as *sawa*, *saadhe* and *paune*.
- **Spoken read-back:** hear measurement values before saving. Choose Hindi or English; Hindi uses Sarvam Bulbul v4 Flash and English uses the browser’s speech synthesis. Visual read-back remains available when audio is muted or unavailable.
- **Seven measurements:** bust, waist, hip, shoulder, sleeve, blouse length and armhole, captured in inches.
- **Garments:** Blouse, Choli and Kurti are available when starting a fitting.
- **Guided Fit Pass:** move through the measurement points one at a time, with voice prompts, skip/back controls and confirmation for values outside expected ranges or unusually different from the customer’s previous fitting.
- **Corrections and clarification:** correct a named value by voice, edit the transcript, adjust a value by touch in quarter-inch steps, undo the last change, or resolve an unlabelled number before it is applied.
- **Voice notes:** save delivery dates and common blouse details alongside an order. For unusual free-form details, start with “note” so the phrase is treated as an order note rather than a measurement.
- **Repeat customers:** use a customer’s previous confirmed fitting as a reference while measuring again.
- **Demo mode:** walk through scripted fitting, correction, clarification and confirmation flows without using a microphone.
- **Order ledger:** review saved orders, fitting notes and measurement corrections. Orders are stored in the current browser on the device.
- **Sample data:** a sample ledger is created the first time the app opens in a browser; it can be restored from the workbench.
- **Mobile-friendly interface:** responsive fitting controls and a web app manifest for adding BolMaap to a device’s home screen.

## How it works

```mermaid
flowchart LR
  B[Mobile browser<br/>recording and fitting UI] -->|audio clip| A[BolMaap Node service]
  A -->|audio| S[Sarvam Saaras v4]
  S -->|transcript| A
  A -->|Hinglish transcript| B
  B --> P[Deterministic parser and validation]
  P --> B
  B -->|Hindi read-back text| A
  A -->|text| T[Sarvam Bulbul v4 Flash]
  T -->|Hindi audio| A
  A -->|WAV audio| B
  B --> L[(Browser localStorage<br/>orders and notes)]
```

The browser records up to 25 seconds of audio and sends it to BolMaap’s same-origin Node API. The server forwards the audio to Sarvam and returns the transcript. BolMaap’s measurement parser then maps known Hinglish/English measurement names and number phrases into structured values. Values without a measurement name are held for clarification; the parser does not save them as a measurement automatically.

The Sarvam API key stays on the server. English read-back uses a browser voice. Hindi read-back uses Sarvam text-to-speech when configured; if speech output is unavailable, the fitting values remain visible on screen.

## Technology

- React 19, TypeScript, Vite 8 and CSS modules
- Node.js HTTP service for the API and production static files
- Sarvam Saaras v4 for speech-to-text and Bulbul v4 Flash for Hindi text-to-speech
- Browser `MediaRecorder` and microphone APIs for audio capture
- Browser `localStorage` for the order ledger
- Docker multi-stage image and Docker Compose for local production-like runs

## Run with Docker Compose

### Requirements

- Docker Engine with Docker Compose v2
- A Sarvam API key for live transcription and Hindi audio read-back

From the repository root, create the local environment file and add your key:

```sh
test -f .env || cp .env.example .env
```

Edit `.env` and set:

```dotenv
SARVAM_API_KEY=your-sarvam-api-key
```

Build and start BolMaap:

```sh
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). The container exposes port `3000` and includes a health check for `/api/health`.

To run in the background and inspect it:

```sh
docker compose up --build -d
docker compose ps
docker compose logs -f bolmaap
```

Check the API configuration:

```sh
curl http://localhost:3000/api/health
```

Example response when the key is present:

```json
{"ok":true,"speechToText":true,"textToSpeech":true}
```

The health endpoint reports whether the key is configured. It does not validate the key or check Sarvam account credits.

Stop the service:

```sh
docker compose down
```

The root `.env` file is ignored by Git. Never commit the real API key.

## Run locally without Docker

### Requirements

- Node.js `>=22.9`
- pnpm `10.34.3` (the version used by the Docker build)

Install dependencies and configure the key:

```sh
npm install --global pnpm@10.34.3
pnpm install
test -f .env || cp .env.example .env
```

Set `SARVAM_API_KEY` in `.env`, then start the Vite development server:

```sh
pnpm dev
```

Open [http://localhost:8443](http://localhost:8443). Vite mounts the same speech API handler used by the production server. Restart the dev server after changing environment variables.

To build and run the production Node service locally:

```sh
pnpm build
PORT=3000 pnpm start
```

## Configuration

| Variable | Required | Description |
| --- | --- | --- |
| `SARVAM_API_KEY` | For live speech | Private Sarvam subscription key. Set it in the server environment or root `.env` file. |
| `PORT` | No | HTTP port. Docker Compose maps port `3000`; the production service uses the provided port or defaults to `8787`. |
| `TRUST_PROXY` | No | Set to `1` only when the service is behind a trusted proxy that overwrites `X-Forwarded-For`. This lets the in-memory rate limiter use the forwarded client IP. |

Without `SARVAM_API_KEY`, the app can still be opened and the scripted demo can be used, but live transcription and Sarvam Hindi audio are unavailable.

## API

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Reports API health and whether the speech services have a configured key. |
| `POST /api/speech/transcribe` | Accepts multipart form data with an `audio` file and returns a Hinglish transcript. |
| `POST /api/speech/synthesize-hi` | Accepts JSON `{ "text": "..." }` and returns Hindi audio as WAV. |

Speech endpoints are same-origin, accept a limited set of audio MIME types, cap audio at 10 MiB, allow up to 12 requests in a burst with an average refill of 45 requests per minute, cap concurrent provider calls at eight, and time out provider requests after 45 seconds. The rate limiter is held in memory per server instance.

## Data handling

- Saved orders and notes live in the browser’s `localStorage`; BolMaap does not currently provide accounts, cloud sync or server-side order storage.
- Live audio is sent to the BolMaap API and forwarded to Sarvam to produce a transcript. Hindi read-back text is sent to Sarvam to produce audio.
- The backend does not persist recordings, transcripts, read-back text or generated audio, and avoids logging their contents.
- Keep `SARVAM_API_KEY` on the server. Do not add it to frontend code or commit it.
- Microphone access requires a secure browser context: use HTTPS in deployment or `localhost` during local development.

Review Sarvam’s current data handling terms before using real customer recordings.

## Deployment

The repository includes a multi-stage `Dockerfile` for running the frontend and API together as one Node service. The live prototype is hosted at [bolmaap.onrender.com](https://bolmaap.onrender.com/). In a hosting environment, configure `SARVAM_API_KEY` as a private service environment variable and let the host provide `PORT`.

## Project structure

```text
backend/       Node API, production HTTP server and backend notes
public/        App icon and web app manifest
src/components Shared UI components
src/hooks/     Order persistence and voice capture hooks
src/lib/       Measurements, Hinglish parser, number handling, speech and orders
src/screens/   Workbench, new fitting, active fitting and saved order views
Dockerfile     Multi-stage production image
docker-compose.yml  Local Compose service on port 3000
```
