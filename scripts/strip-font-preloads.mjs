#!/usr/bin/env node
// Vike preloads every font it sees: all weights and subsets, and from the Worker even when the CSS
// points at the CDN. Without the tags the browser fetches only what the page uses.
import { readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const stripFontPreloads = (html) => html.replace(/<link rel="preload"[^>]*\sas="font"[^>]*>/g, '')

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = 'dist/client'
  for (const name of readdirSync(root, { recursive: true }).filter((name) => name.endsWith('.html'))) {
    const file = join(root, name)
    writeFileSync(file, stripFontPreloads(readFileSync(file, 'utf8')))
  }
}
