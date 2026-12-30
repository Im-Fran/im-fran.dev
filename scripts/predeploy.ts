// Refuses a production deploy with placeholder values: donors would pay and get nothing.
import { readFileSync } from 'node:fs'
import { PLUGINS } from '../shared/plugins.ts'

const problems = [
  (!PLUGINS.length || PLUGINS.some((p) => p.resourceId === 0)) && 'shared/plugins.ts has no real plugins',
  readFileSync('wrangler.jsonc', 'utf8').includes('@example.com') && 'wrangler.jsonc still has example.com addresses',
].filter(Boolean)

if (problems.length) {
  console.error('Not deploying:\n- ' + problems.join('\n- '))
  process.exit(1)
}
