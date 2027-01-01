import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { cdnFiles } from './cdn-upload.mjs'
import { stripFontPreloads } from './strip-font-preloads.mjs'

const build = (...files) => {
  const dir = mkdtempSync(join(tmpdir(), 'cdn-'))
  mkdirSync(join(dir, 'assets', 'static'), { recursive: true })
  for (const file of files) writeFileSync(join(dir, 'assets', 'static', file), 'x')
  return dir
}

test('uploads images and fonts, never JS or CSS', () => {
  const dir = build('a.1.png', 'b.2.woff2', 'c.3.js', 'd.4.css')
  assert.deepEqual(
    cdnFiles(dir).map(({ key, type }) => `${key} ${type}`).sort(),
    ['assets/static/a.1.png image/png', 'assets/static/b.2.woff2 font/woff2'],
  )
  rmSync(dir, { recursive: true })
})

test('refuses a file type it does not know', () => {
  const dir = build('a.1.bmp')
  assert.throws(() => cdnFiles(dir), /a\.1\.bmp/)
  rmSync(dir, { recursive: true })
})

test('strips font preloads only', () => {
  const image = '<link rel="preload" as="image" href="/a.png"/>'
  const font = '<link rel="preload" href="/a.woff2" as="font" type="font/woff2" crossorigin>'
  assert.equal(stripFontPreloads(image + font), image)
})
