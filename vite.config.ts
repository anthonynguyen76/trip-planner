import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { expandLink } from './api/expand-link.ts'

/** Runs the Vercel function api/expand-link in the local dev server too. */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(server) {
      server.middlewares.use('/api/expand-link', async (req, res) => {
        const url = new URL(req.url ?? '', 'http://localhost')
        const { status, body } = await expandLink(url.searchParams.get('url'))
        res.statusCode = status
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify(body))
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), devApi()],
  server: { port: 5173 },
})
