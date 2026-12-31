import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entitles, paidUntil } from './supporter.ts'

test('paid until one calendar month after the last payment, clamped to the month end', () => {
  assert.equal(paidUntil('2027-01-31T10:00:00Z'), '2027-02-28T10:00:00.000Z')
  assert.equal(paidUntil('2026-12-15T00:00:00Z'), '2027-01-15T00:00:00.000Z')
  assert.equal(paidUntil(undefined), null)
})

test('who has the role', () => {
  const now = new Date('2027-01-10T00:00:00Z')
  const row = (status: string, paid_until: string | null = null, revoked_at: string | null = null) => ({ status, paid_until, revoked_at })
  assert.equal(entitles(row('ACTIVE'), now), false) // nothing paid yet
  assert.equal(entitles(row('ACTIVE', '2027-01-09T00:00:00.000Z'), now), true) // renewal being retried
  assert.equal(entitles(row('CANCELLED', '2027-01-20T00:00:00.000Z'), now), true)
  assert.equal(entitles(row('CANCELLED', '2027-01-01T00:00:00.000Z'), now), false)
  assert.equal(entitles(row('SUSPENDED', '2027-01-01T00:00:00.000Z'), now), false)
  assert.equal(entitles(row('APPROVAL_PENDING'), now), false)
  assert.equal(entitles(row('ACTIVE', '2027-02-01T00:00:00.000Z', '2027-01-05T00:00:00.000Z'), now), false)
})
