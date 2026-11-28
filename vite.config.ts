import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { createApiHandler } from './backend/api.mjs'

// Vite config — https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const localEnv = loadEnv(mode, process.cwd(), '')
  process.env.SARVAM_API_KEY ??= localEnv.SARVAM_API_KEY

  return {
    plugins: [
      {
        name: 'bolmaap-speech-api',
        configureServer(server) {
          server.middlewares.use(createApiHandler())
        },
        configurePreviewServer(server) {
          server.middlewares.use(createApiHandler())
        },
      },
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: parseInt(process.env.PORT || '8443', 10),
      strictPort: true,
    },
    preview: {
      host: '0.0.0.0',
      port: parseInt(process.env.PORT || '8443', 10),
    },
  }
})
