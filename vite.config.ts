import react from '@vitejs/plugin-react'
import vike from 'vike/plugin'
import { defineConfig } from 'vite'

// Set by the deploy: images and fonts are then served by the CDN (scripts/cdn-upload.mjs uploads them).
// JS and CSS stay on the Worker.
const cdn = process.env.CDN_URL

export default defineConfig({
  plugins: [vike(), react()],
  // `pnpm dev` serves the pages; `pnpm dev:api` serves the Worker.
  server: { proxy: { '/api': 'http://localhost:8787' } },
  experimental: {
    renderBuiltUrl: (filename) => (cdn && !/\.(js|css|json)$/.test(filename) ? `${cdn}/${filename}` : undefined),
  },
})
