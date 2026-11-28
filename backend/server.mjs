import { createReadStream } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApiHandler } from './api.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const dist = path.resolve(here, '../dist')
const api = createApiHandler()
const port = Number(process.env.PORT || 8787)

const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

function send(res, status, message) {
  res.statusCode = status
  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  res.end(message)
}

async function serveStatic(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed')
  let requested
  try {
    requested = decodeURIComponent(new URL(req.url ?? '/', 'http://bolmaap.local').pathname)
  } catch {
    return send(res, 400, 'Bad request')
  }
  const requestedPath = path.resolve(dist, `.${requested}`)
  if (requestedPath !== dist && !requestedPath.startsWith(`${dist}${path.sep}`)) return send(res, 404, 'Not found')

  let filePath = requestedPath
  try {
    if ((await stat(filePath)).isDirectory()) filePath = path.join(filePath, 'index.html')
    await access(filePath)
  } catch {
    filePath = path.join(dist, 'index.html')
    try {
      await access(filePath)
    } catch {
      return send(res, 503, 'The app has not been built yet. Run the build step before starting the server.')
    }
  }

  const fileStat = await stat(filePath)
  res.statusCode = 200
  res.setHeader('Content-Type', MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream')
  res.setHeader('Content-Length', fileStat.size)
  const relativePath = path.relative(dist, filePath)
  const isHashedAsset = relativePath.startsWith(`assets${path.sep}`) && /\.[a-f0-9]{8,}\./i.test(path.basename(filePath))
  res.setHeader('Cache-Control', isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache')
  if (req.method === 'HEAD') return res.end()
  createReadStream(filePath).pipe(res)
}

const server = http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'microphone=(self)')
  api(req, res, () => void serveStatic(req, res))
})

server.requestTimeout = 60_000
server.headersTimeout = 10_000
server.keepAliveTimeout = 5_000
server.listen(port, '0.0.0.0', () => {
  console.log(`BolMaap listening on port ${port}`)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(1), 10_000).unref()
  })
}
