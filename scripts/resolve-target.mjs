#!/usr/bin/env node
// Maps a tag to its deploy target. Single source of truth for the tag contract:
//   vX.Y.Z      -> production
//   vX.Y.Z.dev  -> development
// Anything else fails. Production is never the fallback.
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export function resolveTarget(tag) {
  if (/^v\d+\.\d+\.\d+$/.test(tag)) return 'production'
  if (/^v\d+\.\d+\.\d+\.dev$/.test(tag)) return 'development'
  throw new Error(`'${tag}' is not vX.Y.Z (production) or vX.Y.Z.dev (development)`)
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(resolveTarget(process.argv[2] ?? ''))
  } catch (error) {
    console.error(`error: ${error.message}`)
    process.exit(1)
  }
}
