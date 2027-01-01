import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FRAN, setup } from './fakes.ts'
import { reconcile, sync } from './supporter.ts'

const ADMIN = '327000000000000000'
const FRIEND = FRAN

function admin() {
  const s = setup()
  s.env.ADMIN_DISCORD_ID = ADMIN
  const post = (path: string, body: unknown, who = ADMIN) => s.call('POST', `/api/admin/${path}`, { who, body: JSON.stringify(body) })
  const grant = (more: Record<string, unknown> = {}) => post('grants', { discordId: FRIEND, months: 2, note: 'cash', ...more })
  const payments = () => s.sqlite.prepare('SELECT * FROM payments ORDER BY paid_at').all() as any[]
  const grants = () => s.sqlite.prepare("SELECT * FROM subscriptions WHERE status = 'GRANT' ORDER BY created_at").all() as any[]
  const me = async () => (await s.call('GET', '/api/supporter', { who: FRIEND })).data
  const later = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  return { ...s, post, grant, payments, grants, me, later }
}

test('only the admin, and only when one is configured', async () => {
  const s = admin()
  assert.equal((await s.call('GET', '/api/admin/grants')).status, 404)
  assert.equal((await s.call('GET', '/api/admin/grants', { who: FRIEND })).status, 404)
  assert.equal((await s.grant({}, )).status, 200)
  assert.equal((await s.post('grants', { discordId: FRIEND, months: 1 }, FRIEND)).status, 404)
  assert.equal((await s.call('POST', '/api/admin/grants', { who: ADMIN, origin: 'https://evil.test', body: '{}' })).status, 403)
  s.env.ADMIN_DISCORD_ID = undefined
  assert.equal((await s.call('GET', '/api/admin/grants', { who: ADMIN })).status, 404)
})

test('a grant is validated', async () => {
  const s = admin()
  for (const bad of [{ discordId: '123' }, { months: 0 }, { months: 25 }, { months: 1.5 }, { note: 'x'.repeat(101) }, { email: 'nope' }]) {
    assert.equal((await s.grant(bad)).status, 400, JSON.stringify(bad))
  }
  assert.equal(s.grants().length, 0)
})

test('a grant gives the role and one access per month as each month starts, without asking PayPal', async () => {
  const s = admin()
  const { data } = await s.grant({ email: 'friend@example.com' })
  assert.deepEqual([data.grants[0].discordId, data.grants[0].note, data.grants[0].live], [FRIEND, 'cash', true])
  assert.deepEqual(s.roles(), ['PUT'])
  assert.equal(s.payments().length, 1)
  assert.deepEqual(s.state.mails.map((m) => m.to), ['friend@example.com'])
  await sync(s.env, s.fetcher, s.grants()[0].id, s.later(35))
  await sync(s.env, s.fetcher, s.grants()[0].id, s.later(36))
  assert.equal(s.payments().length, 2)
  const view = await s.me()
  assert.deepEqual([view.status, view.member, view.available], ['gift', true, 2])
})

test('the role is taken back when the grant ends, and then the cron leaves it alone', async () => {
  const s = admin()
  await s.grant({ months: 1 })
  await reconcile(s.env, s.fetcher, s.later(40))
  assert.deepEqual(s.roles(), ['PUT', 'DELETE'])
  s.sqlite.prepare("UPDATE subscriptions SET checked_at = 'x'").run()
  await reconcile(s.env, s.fetcher, s.later(41))
  assert.equal(s.grants()[0].checked_at, 'x')
})

test('a second grant starts when the first ends', async () => {
  const s = admin()
  await s.grant({ months: 1 })
  await s.grant({ months: 1 })
  const [first, second] = s.grants()
  assert.equal(second.created_at, first.paid_until)
  assert.equal(s.payments().length, 1)
  assert.equal((await s.me()).until, second.paid_until)
  await reconcile(s.env, s.fetcher, s.later(40))
  assert.equal(s.payments().length, 2)
  assert.ok(!s.roles().includes('DELETE'))
})

test('ending a grant takes the role back and keeps what was given', async () => {
  const s = admin()
  const { data } = await s.grant()
  assert.equal((await s.post('grants/end', { id: data.grants[0].id })).data.grants[0].live, false)
  assert.deepEqual(s.roles(), ['PUT', 'DELETE'])
  await sync(s.env, s.fetcher, data.grants[0].id, s.later(35))
  assert.equal(s.payments().length, 1)
  assert.equal((await s.post('grants/end', { id: data.grants[0].id })).status, 404)
})
