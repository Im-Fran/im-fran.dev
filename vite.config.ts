import react from '@vitejs/plugin-react'
import vike from 'vike/plugin'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [vike(), react()],
  // `pnpm dev` serves the pages; `pnpm dev:api` serves the Worker.
  server: { proxy: { '/api': 'http://localhost:8787' } },
})
