import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSession, signSession } from './session.ts'

const now = new Date('2027-01-01T00:00:00Z')
const user = { id: '42', name: 'frán ☕' }

test('a signed session reads back; anything altered, foreign or expired does not', async () => {
  const value = await signSession(user, 'secret', now)
  assert.deepEqual(await readSession(`a=1; session=${value}`, 'secret', now), user)

  const [body, mac] = value.split('.')
  const forged = Buffer.from(JSON.stringify({ id: '1', name: 'x', exp: 9e12 })).toString('base64url')
  assert.equal(await readSession(`session=${value}`, 'other', now), null)
  assert.equal(await readSession(`session=${forged}.${mac}`, 'secret', now), null)
  assert.equal(await readSession(`session=${body}.`, 'secret', now), null)
  assert.equal(await readSession(`session=${value}`, 'secret', new Date('2027-02-01T00:00:00Z')), null)
  assert.equal(await readSession(null, 'secret', now), null)
  assert.equal(await readSession('session=garbage', 'secret', now), null)
})
