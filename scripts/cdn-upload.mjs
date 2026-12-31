#!/usr/bin/env node
// Uploads the images and fonts of a build to a CDN bucket: node scripts/cdn-upload.mjs <bucket>
// Their names carry a content hash, so they are cached forever. JS and CSS stay on the Worker.
import { execFileSync } from 'node:child_process'
import { readdirSync, realpathSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const TYPES = {
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
}

/** The files of `<dir>/assets` that belong to the CDN, keyed by their path under `dir`. */
export function cdnFiles(dir) {
  return readdirSync(join(dir, 'assets'), { recursive: true })
    .map((name) => `assets/${name.replaceAll('\\', '/')}`)
    .filter((key) => statSync(join(dir, key)).isFile() && !['.js', '.css', '.json', '.map'].includes(extname(key)))
    .map((key) => {
      const type = TYPES[extname(key)]
      if (!type) throw new Error(`${key}: no content type for this extension, add it to scripts/cdn-upload.mjs`)
      return { key, file: join(dir, key), type }
    })
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const bucket = process.argv[2]
  if (!bucket) throw new Error('usage: node scripts/cdn-upload.mjs <bucket>')
  for (const { key, file, type } of cdnFiles('dist/client')) {
    execFileSync(
      'pnpm',
      ['wrangler', 'r2', 'object', 'put', `${bucket}/${key}`, '--file', file, '--content-type', type,
        '--cache-control', 'public, max-age=31536000, immutable', '--remote'],
      { stdio: 'inherit' },
    )
  }
}
