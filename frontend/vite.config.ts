import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development the Vite dev server doubles as the API gateway: every
// /api/<service> prefix is proxied to the matching backend microservice, so the
// browser only ever talks to one origin (no CORS, same paths as production).
const services: Record<string, number> = {
  '/api/auth': 8001,
  '/api/documents': 8002,
  '/api/ai': 8003,
  '/api/study': 8004,
  '/api/progress': 8005,
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: Object.fromEntries(
      Object.entries(services).map(([prefix, port]) => [
        prefix,
        // AI generation can take minutes on large documents - never time out here.
        { target: `http://127.0.0.1:${port}`, changeOrigin: true, timeout: 0, proxyTimeout: 0 },
      ]),
    ),
  },
})
