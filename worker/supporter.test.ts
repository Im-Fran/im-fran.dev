import assert from 'node:assert/strict'
import { test } from 'node:test'
import { accessOf, unlock } from './access.ts'
import { FRAN, setup, SIGNED } from './fakes.ts'
import { ownsResource } from './voxel.ts'
import { reconcile, revoke, sync } from './supporter.ts'

const at = (iso: string) => new Date(iso)
const NOW = at('2027-01-10T00:00:00Z')
const DAY = 24 * 60 * 60 * 1000

const recent = () => new Date(Date.now() - DAY).toISOString()

test('an active subscription gets the role and one welcome', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(s.welcomes(), 1)
  assert.deepEqual(s.roles(), ['PUT', 'PUT'])
  assert.equal(s.row('I-1').has_role, 1)
  assert.equal(s.row('I-1').paid_until, '2027-02-05T00:00:00.000Z')
})

test('two syncs at once welcome once', async () => {
  const s = setup()
  s.add('I-1')
  await Promise.all([sync(s.env, s.fetcher, 'I-1', NOW), sync(s.env, s.fetcher, 'I-1', NOW)])
  assert.equal(s.welcomes(), 1)
})

test('cancelled keeps the role until the paid date, then the cron removes it', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  s.state.subs.get('I-1')!.status = 'CANCELLED'
  delete s.state.subs.get('I-1')!.billing_info
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(s.row('I-1').has_role, 1)
  await reconcile(s.env, s.fetcher, at('2027-02-05T01:00:00Z'))
  assert.equal(s.roles().at(-1), 'DELETE')
  assert.equal(s.row('I-1').has_role, 0)
})

test('a failed Discord call keeps the subscription, alerts once, and the next run grants the role', async () => {
  const s = setup()
  s.add('I-1')
  s.state.roleDown = true
  await sync(s.env, s.fetcher, 'I-1', NOW)
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(s.row('I-1').has_role, 0)
  assert.equal(s.welcomes(), 0)
  assert.equal(s.state.mails.length, 1)
  s.state.roleDown = false
  await reconcile(s.env, s.fetcher, at('2027-01-10T01:00:00Z'))
  assert.equal(s.row('I-1').has_role, 1)
  assert.equal(s.welcomes(), 1)
})

test('a failed welcome is sent on the next sync', async () => {
  const s = setup()
  s.add('I-1')
  s.state.welcomeDown = true
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(s.row('I-1').welcomed_at, null)
  s.state.welcomeDown = false
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(s.welcomes(), 1)
})

test('revoke removes the role and a later sync does not restore it', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  await revoke(s.env, s.fetcher, 'I-1', NOW)
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.deepEqual(s.state.cancelled, ['I-1'])
  assert.equal(s.row('I-1').has_role, 0)
  assert.equal(s.roles().at(-1), 'DELETE')
  assert.match(s.state.mails[0].text, /refund|chargeback/i)
})

test('a second active subscription is cancelled and the owner alerted', async () => {
  const s = setup()
  s.add('I-1')
  s.add('I-2')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  await sync(s.env, s.fetcher, 'I-2', at('2027-01-10T00:01:00Z'))
  assert.deepEqual(s.state.cancelled, ['I-2'])
  assert.equal(s.state.mails.length, 1)
  assert.equal(s.welcomes(), 1)
})

test('a stale active row does not cancel the new subscription', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  s.state.subs.get('I-1')!.status = 'CANCELLED' // the webhook was lost
  s.add('I-2')
  await sync(s.env, s.fetcher, 'I-2', at('2027-01-10T00:01:00Z'))
  assert.deepEqual(s.state.cancelled, [])
})

test('another plan, a bad custom_id or an unknown id is ignored', async () => {
  const s = setup()
  s.add('I-1')
  s.state.subs.get('I-1')!.plan_id = 'P-OTHER'
  s.add('I-2', 'ACTIVE', undefined, 'not-a-snowflake')
  for (const id of ['I-1', 'I-2', 'I-NOPE']) assert.equal(await sync(s.env, s.fetcher, id, NOW), null)
  assert.deepEqual(s.state.discord, [])
})

test('subscribing again later does not welcome again', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  s.state.subs.get('I-1')!.status = 'CANCELLED'
  await sync(s.env, s.fetcher, 'I-1', NOW)
  s.add('I-2', 'ACTIVE', '2027-03-01T00:00:00Z')
  await sync(s.env, s.fetcher, 'I-2', at('2027-03-01T00:00:00Z'))
  assert.equal(s.welcomes(), 1)
})

test('the cron takes at most 10, skips the finished ones and survives a failure', async () => {
  const s = setup()
  for (let i = 0; i < 12; i++) {
    const who = `1000000000000001${String(i).padStart(2, '0')}`
    s.add(`I-${i}`, 'ACTIVE', '2027-01-05T00:00:00Z', who)
    await sync(s.env, s.fetcher, `I-${i}`, NOW)
  }
  s.state.broken = 'I-0'
  s.state.discord.length = 0
  await reconcile(s.env, s.fetcher, new Date(NOW.getTime() + 2 * DAY))
  assert.equal(s.roles().length, 9)

  s.sqlite.exec("UPDATE subscriptions SET status = 'APPROVAL_PENDING', has_role = 0, paid_until = NULL")
  s.state.discord.length = 0
  await reconcile(s.env, s.fetcher, new Date(NOW.getTime() + 30 * DAY))
  assert.deepEqual(s.state.discord, [])
})

test('the cron does nothing until configured', async () => {
  const s = setup()
  s.add('I-1')
  await reconcile({ ...s.env, DISCORD_BOT_TOKEN: undefined }, s.fetcher, NOW)
  assert.deepEqual(s.state.discord, [])
})

test('not configured: supporter routes answer 503 and the rest still works', async () => {
  const s = setup()
  s.env.DISCORD_BOT_TOKEN = undefined
  const res = await s.call('GET', '/api/supporter')
  assert.equal(res.status, 503)
  assert.match(res.data.error, /not available yet/)
  assert.equal((await s.call('GET', '/api/version')).status, 200)
})

test('sign-in round trip joins the server and sets a session', async () => {
  const s = setup()
  const out = await s.call('GET', '/api/auth/discord', { origin: null })
  assert.equal(out.status, 302)
  const to = new URL(out.headers.get('location')!)
  assert.equal(to.searchParams.get('scope'), 'identify guilds.join')
  assert.equal(to.searchParams.get('redirect_uri'), 'https://site.test/api/auth/callback')
  const state = to.searchParams.get('state')!

  const back = await s.call('GET', `/api/auth/callback?code=c&state=${state}`, { origin: null, headers: { cookie: `state=${state}` } })
  assert.equal(back.status, 302)
  assert.equal(back.headers.get('location'), 'https://site.test/supporter')
  const session = back.headers.getSetCookie().find((c) => c.startsWith('session='))!
  assert.match(session, /HttpOnly; Secure; SameSite=Lax/)
  assert.deepEqual(s.state.discord, [`PUT /guilds/guild/members/${FRAN}`])
  const me = await s.call('GET', '/api/supporter', { headers: { cookie: session.split(';')[0] } })
  assert.deepEqual(me.data, {
    user: { id: FRAN, name: 'Fran' },
    status: 'none',
    until: null,
    roleOk: true,
    member: false,
    available: 0,
    unlocked: [],
    pending: [],
    owned: [],
    account: { displayName: 'Fran', email: '', voxelUsername: null },
  })
})

test('a wrong or missing state sets no session', async () => {
  const s = setup()
  for (const headers of [{}, { cookie: 'state=other' }] as Record<string, string>[]) {
    const res = await s.call('GET', '/api/auth/callback?code=c&state=abc', { origin: null, headers })
    assert.equal(res.headers.get('location'), 'https://site.test/supporter?error=signin')
    assert.ok(!res.headers.getSetCookie().some((c) => c.startsWith('session=')))
  }
})

test('subscribing needs a session and the same origin', async () => {
  const s = setup()
  assert.equal((await s.call('POST', '/api/supporter/subscribe')).status, 401)
  assert.equal((await s.call('POST', '/api/supporter/subscribe', { who: FRAN, origin: 'https://evil.test' })).status, 403)
  assert.equal((await s.call('POST', '/api/supporter/subscribe', { who: FRAN, origin: null })).status, 403)
  assert.equal(s.state.created, undefined)
})

test('subscribe, return from PayPal, get the role; a second subscribe is refused', async () => {
  const s = setup()
  const res = await s.call('POST', '/api/supporter/subscribe', { who: FRAN })
  assert.deepEqual(res.data, { url: 'https://paypal.test/approve' })
  assert.equal(s.state.created.custom_id, FRAN)
  assert.equal(s.state.created.application_context.return_url, 'https://site.test/supporter')
  assert.equal(s.row('I-NEW').status, 'APPROVAL_PENDING')

  s.add('I-NEW', 'ACTIVE', recent())
  const me = await s.call('GET', '/api/supporter?subscription_id=I-NEW', { who: FRAN })
  assert.equal(me.data.status, 'active')
  assert.equal(me.data.roleOk, true)
  assert.equal(s.welcomes(), 1)
  assert.equal((await s.call('POST', '/api/supporter/subscribe', { who: FRAN })).status, 409)
})

test('the subscription_id of someone else is not synced', async () => {
  const s = setup()
  s.add('I-OTHER', 'ACTIVE', recent(), '200000000000000002')
  const me = await s.call('GET', '/api/supporter?subscription_id=I-OTHER', { who: FRAN })
  assert.equal(me.data.status, 'none')
  assert.deepEqual(s.state.discord, [])
})

test('cancel keeps access until the paid date', async () => {
  const s = setup()
  assert.equal((await s.call('POST', '/api/supporter/cancel', { who: FRAN })).status, 404)
  s.add('I-1', 'ACTIVE', recent())
  await sync(s.env, s.fetcher, 'I-1')
  const res = await s.call('POST', '/api/supporter/cancel', { who: FRAN })
  assert.equal(res.data.status, 'cancelled')
  assert.ok(res.data.until > new Date().toISOString())
  assert.deepEqual(s.state.cancelled, ['I-1'])
  assert.equal(s.row('I-1').has_role, 1)
})

test('a webhook with a bad signature changes nothing', async () => {
  const s = setup()
  s.add('I-1', 'ACTIVE', recent())
  s.state.signature = 'FAILURE'
  assert.equal((await s.hook('BILLING.SUBSCRIPTION.ACTIVATED', { id: 'I-1' })).status, 400)
  assert.equal(s.row('I-1'), undefined)
  assert.deepEqual(s.state.discord, [])
})

test('the signature is checked against the raw body and this environment webhook', async () => {
  const s = setup()
  const body = '{"event_type":"X",  "resource":{"note":"\\u00e9 $& spaced"}}'
  await s.call('POST', '/api/paypal/webhook', { origin: null, body, headers: SIGNED })
  assert.ok(s.state.verifyBody.includes(`"webhook_event":${body}`))
  assert.equal(JSON.parse(s.state.verifyBody).webhook_id, 'WH')
  assert.equal(JSON.parse(s.state.verifyBody).transmission_id, 't1')
})

test('a repeated activation webhook welcomes once, and a refund removes the role', async () => {
  const s = setup()
  s.add('I-1', 'ACTIVE', recent())
  await s.hook('BILLING.SUBSCRIPTION.ACTIVATED', { id: 'I-1' })
  await s.hook('PAYMENT.SALE.COMPLETED', { id: 'SALE1', billing_agreement_id: 'I-1' })
  assert.equal(s.welcomes(), 1)
  assert.equal((await s.hook('PAYMENT.SALE.REFUNDED', { id: 'R1', sale_id: 'SALE1' })).status, 200)
  assert.equal(s.row('I-1').has_role, 0)
  assert.ok(s.row('I-1').revoked_at)
})

test('a webhook for something else is accepted and ignored; a PayPal outage asks for a retry', async () => {
  const s = setup()
  assert.equal((await s.hook('PAYMENT.SALE.COMPLETED', { id: 'SALE9' })).status, 200)
  s.state.broken = 'I-1'
  assert.equal((await s.hook('BILLING.SUBSCRIPTION.ACTIVATED', { id: 'I-1' })).status, 502)
})

test('a refund or reversal that names the sale in another way still removes the role', async () => {
  for (const [type, resource] of [
    ['PAYMENT.SALE.REVERSED', { id: 'SALE1' }],
    ['PAYMENT.SALE.REVERSED', { id: 'X', sale_id: 'SALE1' }],
    ['PAYMENT.SALE.REFUNDED', { id: 'R1' }],
  ] as const) {
    const s = setup()
    s.state.refund = { sale_id: 'SALE1' }
    s.add('I-1', 'ACTIVE', recent())
    await s.hook('BILLING.SUBSCRIPTION.ACTIVATED', { id: 'I-1' })
    await s.hook(type, resource)
    assert.equal(s.row('I-1').has_role, 0, type)
  }
})

test('a refund that cannot be matched alerts the owner', async () => {
  const s = setup()
  assert.equal((await s.hook('PAYMENT.SALE.REFUNDED', { id: 'R1', sale_id: 'UNKNOWN' })).status, 200)
  assert.equal((await s.hook('PAYMENT.SALE.REVERSED', { id: 'UNKNOWN' })).status, 200)
  assert.equal(s.state.mails.length, 2)
})

test('the refund removes the role and tells the owner even if PayPal cannot cancel', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  s.state.cancelDown = true
  await assert.rejects(revoke(s.env, s.fetcher, 'I-1', NOW))
  assert.equal(s.row('I-1').has_role, 0)
  assert.equal(s.state.mails.length, 1)
})

test('active with no payment yet gives nothing', async () => {
  const s = setup()
  s.add('I-1')
  delete s.state.subs.get('I-1')!.billing_info
  await sync(s.env, s.fetcher, 'I-1')
  assert.deepEqual(s.state.discord, [])
  const me = await s.call('GET', '/api/supporter', { who: FRAN })
  assert.equal(me.data.status, 'pending')
  assert.equal((await s.call('POST', '/api/supporter/subscribe', { who: FRAN })).status, 409)
})

test('a suspended subscription is reported as such', async () => {
  const s = setup()
  s.add('I-1', 'SUSPENDED', '2026-01-01T00:00:00Z')
  await sync(s.env, s.fetcher, 'I-1')
  const me = await s.call('GET', '/api/supporter', { who: FRAN })
  assert.equal(me.data.status, 'suspended')
})

test('a plan change keeps managing existing subscribers, and price overrides are never accepted', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  s.env.PAYPAL_PLAN_ID = 'P-NEW'
  await revoke(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(s.row('I-1').has_role, 0)

  s.add('I-2')
  s.state.subs.get('I-2')!.plan_id = 'P-NEW'
  Object.assign(s.state.subs.get('I-2')!, { plan_overridden: true })
  assert.equal(await sync(s.env, s.fetcher, 'I-2', NOW), null)
})

test('members who left neither email the owner nor jump the queue', async () => {
  const s = setup()
  s.state.memberGone = true
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(s.state.mails.length, 0)
  assert.equal(s.row('I-1').checked_at, NOW.toISOString())

  s.state.memberGone = false
  s.state.roleDown = true
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(s.row('I-1').checked_at, new Date(NOW.getTime() - 23 * 60 * 60 * 1000).toISOString())
})

test('old attempts are not re-read on each visit, one broken row does not break the page, and attempts are limited', async () => {
  const s = setup()
  const old = new Date(Date.now() - 10 * DAY).toISOString()
  const insert = s.sqlite.prepare('INSERT INTO subscriptions (id, discord_id, status, checked_at, created_at) VALUES (?, ?, ?, ?, ?)')
  insert.run('I-OLD', FRAN, 'APPROVAL_PENDING', old, old)
  s.state.broken = 'I-OLD'
  assert.equal((await s.call('GET', '/api/supporter', { who: FRAN })).status, 200)

  s.state.broken = 'I-BAD'
  insert.run('I-BAD', FRAN, 'APPROVAL_PENDING', old, new Date().toISOString())
  assert.equal((await s.call('GET', '/api/supporter', { who: FRAN })).status, 200)

  s.state.broken = ''
  for (let i = 0; i < 5; i++) insert.run(`I-P${i}`, FRAN, 'APPROVAL_PENDING', new Date().toISOString(), new Date().toISOString())
  assert.equal((await s.call('POST', '/api/supporter/subscribe', { who: FRAN })).status, 429)
})

test('one duplicate payment sends one email', async () => {
  const s = setup()
  s.add('I-1')
  s.add('I-2')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  await Promise.all([1, 2, 3].map(() => sync(s.env, s.fetcher, 'I-2', at('2027-01-10T00:01:00Z'))))
  assert.equal(s.state.mails.length, 1)
})

test('a webhook without the signature headers costs no PayPal call', async () => {
  const s = setup()
  assert.equal((await s.call('POST', '/api/paypal/webhook', { origin: null, body: '{}' })).status, 400)
  assert.equal(s.state.verifyBody, '')
})

test('re-check puts a lost role back, only for who is paid up', async () => {
  const s = setup()
  const press = () => s.call('POST', '/api/supporter/recheck', { who: FRAN })

  await press()
  assert.deepEqual(s.roles(), [])

  s.add('I-1', 'ACTIVE', recent())
  await sync(s.env, s.fetcher, 'I-1')
  s.state.discord.length = 0 // from here on the role was removed by hand
  const res = await press()
  assert.equal(res.data.status, 'active')
  assert.ok(s.roles().includes('PUT'))
  assert.equal(s.welcomes(), 0)

  s.state.memberGone = true
  const gone = await press()
  assert.equal(gone.status, 409)
  assert.match(gone.data.error, /sign in again/)
})

// The refund lands first in Discord and the grant already on its way lands after it.
for (const [name, grant] of [
  ['sync', (s: ReturnType<typeof setup>) => sync(s.env, s.fetcher, 'I-1')],
  ['re-check', (s: ReturnType<typeof setup>) => s.call('POST', '/api/supporter/recheck', { who: FRAN })],
] as const) {
  test(`a refund during a ${name} role grant still removes the role`, async () => {
    const s = setup()
    s.add('I-1', 'ACTIVE', recent())
    await sync(s.env, s.fetcher, 'I-1')
    s.state.beforeGrant = () => revoke(s.env, s.fetcher, 'I-1')
    await grant(s)
    assert.equal(s.roles().at(-1), 'DELETE')
    assert.equal(s.row('I-1').has_role, 0)
  })
}

test('a paid period that ends during a re-check grant is still recorded, so the cron takes the role back', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const s = setup()
  s.add('I-1', 'CANCELLED', '2027-01-05T00:00:00Z')
  await sync(s.env, s.fetcher, 'I-1')
  // The first grant is the re-check's own sync; the period ends during the second, the one it sends itself.
  s.state.beforeGrant = async () => {
    s.state.beforeGrant = async () => t.mock.timers.setTime(at('2027-02-05T00:00:01Z').getTime())
  }
  t.mock.timers.setTime(at('2027-02-04T23:59:59Z').getTime())
  await s.call('POST', '/api/supporter/recheck', { who: FRAN })
  assert.equal(s.row('I-1').has_role, 1)
  await reconcile(s.env, s.fetcher)
  assert.equal(s.roles().at(-1), 'DELETE')
})

const payments = (s: ReturnType<typeof setup>) => s.sqlite.prepare('SELECT * FROM payments ORDER BY paid_at').all() as any[]
const addPaid = (s: ReturnType<typeof setup>, paid = '2027-01-05T00:00:00Z') => s.add('I-1', 'ACTIVE', paid, FRAN, 'fran@example.com')

test('each charge gives one access and one email, however often it is seen', async () => {
  const s = setup()
  addPaid(s)
  await Promise.all([sync(s.env, s.fetcher, 'I-1', NOW), sync(s.env, s.fetcher, 'I-1', NOW)])
  assert.equal(payments(s).length, 1)
  assert.deepEqual(s.state.mails.map((m) => m.to), ['fran@example.com'])
  assert.match(s.state.mails[0].text, /\/supporter#access/)
  addPaid(s, '2027-02-05T00:00:00Z')
  await sync(s.env, s.fetcher, 'I-1', at('2027-02-06T00:00:00Z'))
  assert.equal((await accessOf(s.env, FRAN)).available, 2)
  assert.equal(s.state.mails.length, 2)
})

test('without an email the access is kept and the email waits for an address', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(s.state.mails.length, 0)
  assert.equal((await accessOf(s.env, FRAN)).available, 1)
  s.sqlite.prepare('INSERT INTO accounts (discord_id, email) VALUES (?, ?)').run(FRAN, 'new@example.com')
  await reconcile(s.env, s.fetcher, NOW)
  await reconcile(s.env, s.fetcher, NOW)
  assert.deepEqual(s.state.mails.map((m) => m.to), ['new@example.com'])
})

test('a failed email is retried by the cron', async () => {
  const s = setup()
  addPaid(s)
  const send = s.env.EMAIL.send
  s.env.EMAIL.send = async () => {
    throw new Error('down')
  }
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(payments(s)[0].emailed_at, null)
  s.env.EMAIL.send = send
  await reconcile(s.env, s.fetcher, NOW)
  assert.equal(s.state.mails.length, 1)
})

test('a refund voids the unused access of the latest charge only', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  s.add('I-1', 'ACTIVE', '2027-02-05T00:00:00Z')
  await sync(s.env, s.fetcher, 'I-1', at('2027-02-06T00:00:00Z'))
  await revoke(s.env, s.fetcher, 'I-1', at('2027-02-07T00:00:00Z'))
  assert.deepEqual(payments(s).map((p) => Boolean(p.voided_at)), [false, true])
  assert.equal((await accessOf(s.env, FRAN)).available, 1)
})

const post = (s: ReturnType<typeof setup>, path: string, body: unknown) =>
  s.call('POST', `/api/supporter/${path}`, { who: FRAN, body: JSON.stringify(body) })

test('account details are validated and saved', async () => {
  const s = setup()
  for (const bad of [{ displayName: '', email: 'a@b.co' }, { displayName: 'x'.repeat(41), email: 'a@b.co' }, { displayName: 'Fran', email: 'nope' }, null]) {
    assert.equal((await post(s, 'account', bad)).status, 400)
  }
  const { data } = await post(s, 'account', { displayName: ' Fran ', email: 'a@b.co' })
  assert.deepEqual(data.account, { displayName: 'Fran', email: 'a@b.co', voxelUsername: null })
})

test('linking voxel stores the resolved user, and an unknown username saves nothing', async () => {
  const s = setup()
  const missing = await post(s, 'voxel', { username: 'nobody' })
  assert.deepEqual([missing.status, missing.data.error], [404, 'We could not find that voxel.shop username.'])
  assert.equal((await post(s, 'voxel', { username: '  ' })).status, 400)
  const { data } = await post(s, 'voxel', { username: 'fran' })
  assert.equal(data.account.voxelUsername, 'Fran')
})

test('account routes need a session and the same origin', async () => {
  const s = setup()
  assert.equal((await s.call('POST', '/api/supporter/account')).status, 401)
  assert.equal((await s.call('POST', '/api/supporter/voxel', { who: FRAN, origin: 'https://evil.test' })).status, 403)
})

async function ready() {
  const s = setup()
  s.env.SANDBOX_COUPONS = 'true'
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  await post(s, 'voxel', { username: 'fran' })
  return s
}

test('unlocking spends one access and adds the buyer', async () => {
  const s = await ready()
  const { data } = await post(s, 'unlock', { resourceId: 1478 })
  assert.deepEqual([data.available, data.unlocked, s.state.granted], [0, [1478], ['1478']])
  const again = await post(s, 'unlock', { resourceId: 1645 })
  assert.deepEqual([again.status, again.data.error], [409, 'You have no access left to use.'])
})

test('two unlocks at once spend one access', async () => {
  const s = await ready()
  s.add('I-1', 'ACTIVE', '2027-02-05T00:00:00Z')
  await sync(s.env, s.fetcher, 'I-1', at('2027-02-06T00:00:00Z'))
  await Promise.all([post(s, 'unlock', { resourceId: 1478 }), post(s, 'unlock', { resourceId: 1478 })])
  assert.equal((await accessOf(s.env, FRAN)).available, 1)
  assert.equal(s.state.granted.length, 1)
})

test('a failed addBuyer keeps the access and alerts', async () => {
  const s = await ready()
  s.state.voxelDown = true
  assert.equal((await post(s, 'unlock', { resourceId: 1478 })).status, 502)
  assert.equal((await accessOf(s.env, FRAN)).available, 1)
  assert.equal(s.state.mails.at(-1)!.to, 'owner@example.com')
})

test('a plugin already owned is marked without spending an access', async () => {
  const s = await ready()
  s.state.owned = true
  const { data } = await post(s, 'unlock', { resourceId: 1478 })
  assert.deepEqual([data.available, data.unlocked, s.state.granted], [1, [1478], []])
})

test('only Super plugins, only with voxel linked, and sandbox never adds buyers', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal((await post(s, 'unlock', { resourceId: 1 })).status, 400)
  assert.equal((await post(s, 'unlock', { resourceId: 1478 })).status, 409)
  await post(s, 'voxel', { username: 'fran' })
  assert.equal((await post(s, 'unlock', { resourceId: 1478 })).status, 200)
  assert.deepEqual(s.state.granted, [])
})

test('each refund voids the access of the charge it refunds, also on redelivery', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  s.add('I-1', 'ACTIVE', '2027-02-05T00:00:00Z')
  await sync(s.env, s.fetcher, 'I-1', at('2027-02-06T00:00:00Z'))
  s.state.sales = { JAN: { create_time: '2027-01-05T00:00:03Z' }, FEB: { create_time: '2027-02-04T23:59:58Z' } }
  const refund = (sale_id: string) => s.hook('PAYMENT.SALE.REFUNDED', { sale_id, billing_agreement_id: 'I-1' })
  const voided = () => payments(s).map((p) => Boolean(p.voided_at))

  await refund('JAN')
  assert.deepEqual(voided(), [true, false])
  await refund('JAN')
  assert.deepEqual(voided(), [true, false])
  await refund('FEB')
  assert.deepEqual(voided(), [true, true])
})

test('a refund landing while a charge is recorded still voids it', async () => {
  const s = setup()
  s.add('I-1')
  const { prepare } = s.env.DB
  s.env.DB.prepare = (sql) => {
    if (sql.startsWith('INSERT OR IGNORE INTO payments')) s.sqlite.prepare("UPDATE subscriptions SET revoked_at = 'now'").run()
    return prepare(sql)
  }
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(payments(s)[0].voided_at, 'now')
})

test('a refund during an unlock that then fails does not give the access back', async () => {
  const s = await ready()
  const { fetcher } = s
  s.state.voxelDown = true
  const refunding = (async (input: any, init?: RequestInit) => {
    if (String(input).endsWith('/v1/addBuyer')) await revoke(s.env, fetcher, 'I-1', NOW)
    return fetcher(input, init)
  }) as typeof fetch
  await unlock(s.env, refunding, FRAN, 1478, NOW)
  assert.deepEqual([(await accessOf(s.env, FRAN)).available, (await accessOf(s.env, FRAN)).unlocked], [0, []])
})

test('a refund that matches no recorded charge tells the owner', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  await revoke(s.env, s.fetcher, 'I-1', NOW, '2026-11-05T00:00:00Z')
  assert.ok(s.state.mails.some((m) => m.subject === 'Refunded charge has no access on record'))
  assert.equal(payments(s)[0].voided_at, null)
})

test('without an access left, voxel is not asked and nothing is recorded', async () => {
  const s = setup()
  s.env.SANDBOX_COUPONS = 'true'
  s.state.owned = true
  await post(s, 'voxel', { username: 'fran' })
  const res = await post(s, 'unlock', { resourceId: 1478 })
  assert.deepEqual([res.status, res.data.error, payments(s).length], [409, 'You have no access left to use.', 0])
})

test('an addBuyer whose answer is lost keeps the access spent if voxel added the buyer', async () => {
  const s = await ready()
  const lost = (async (input: any, init?: RequestInit) => {
    if (!String(input).endsWith('/v1/addBuyer')) return s.fetcher(input, init)
    s.state.owned = true
    throw new Error('connection reset')
  }) as typeof fetch
  assert.equal(await unlock(s.env, lost, FRAN, 1478, NOW), null)
  assert.deepEqual([(await accessOf(s.env, FRAN)).available, (await accessOf(s.env, FRAN)).unlocked], [0, [1478]])
})

// What a Worker stopped between the claim and voxel's answer leaves behind.
const interrupt = (s: ReturnType<typeof setup>) => s.sqlite.prepare('UPDATE payments SET resource_id = 1478, voxel_user_id = 42').run()

test('an interrupted unlock is not shown as unlocked and can be finished', async () => {
  const s = await ready()
  interrupt(s)
  const before = (await s.call('GET', '/api/supporter', { who: FRAN })).data
  assert.deepEqual([before.available, before.unlocked, before.pending], [0, [], [1478]])
  const { data } = await post(s, 'unlock', { resourceId: 1478 })
  assert.deepEqual([data.unlocked, data.pending, s.state.granted], [[1478], [], ['1478']])
})

test('finishing an unlock voxel already did adds no buyer, and a failure keeps it pending', async () => {
  const s = await ready()
  interrupt(s)
  s.state.voxelDown = true
  assert.equal((await post(s, 'unlock', { resourceId: 1478 })).status, 502)
  assert.deepEqual((await accessOf(s.env, FRAN)).pending, [1478])
  s.state.owned = true
  assert.deepEqual((await post(s, 'unlock', { resourceId: 1478 })).data.unlocked, [1478])
  assert.deepEqual(s.state.granted, [])
})

test('an unfinished unlock goes to the voxel account it was started with', async () => {
  const s = await ready()
  interrupt(s)
  s.sqlite.prepare('UPDATE accounts SET voxel_user_id = 99').run()
  await post(s, 'unlock', { resourceId: 1478 })
  assert.deepEqual(s.state.buyers, ['42'])
})

test('a second request cannot work on an unlock that is still running', async () => {
  const s = await ready()
  let second: Awaited<ReturnType<typeof unlock>> | undefined
  const slow = (async (input: any, init?: RequestInit) => {
    if (!String(input).endsWith('/v1/addBuyer')) return s.fetcher(input, init)
    second ??= await unlock(s.env, s.fetcher, FRAN, 1478, NOW)
    return s.fetcher(input, init)
  }) as typeof fetch
  assert.equal(await unlock(s.env, slow, FRAN, 1478, NOW), null)
  assert.deepEqual([second?.status, s.state.buyers, (await accessOf(s.env, FRAN)).unlocked], [409, ['42'], [1478]])
})

test('a member sees which plugins their voxel account already has, on any page of buyers', async () => {
  const s = await ready()
  s.state.otherBuyers = 3
  s.state.owned = true
  const { data } = await s.call('GET', '/api/supporter', { who: FRAN })
  assert.deepEqual([data.owned, data.unlocked, data.available], [[1478, 1645], [], 1])
})

test('the page still loads when voxel cannot list buyers, and non-members are not looked up', async () => {
  const s = await ready()
  s.state.listDown = true
  const member = await s.call('GET', '/api/supporter', { who: FRAN })
  assert.deepEqual([member.status, member.data.owned], [200, []])
  const other = setup()
  other.state.owned = true
  await post(other, 'voxel', { username: 'fran' })
  assert.deepEqual((await other.call('GET', '/api/supporter', { who: FRAN })).data.owned, [])
})

test('all pages of one buyer lookup share a single deadline', async () => {
  const s = setup()
  s.state.otherBuyers = 3
  const signals: unknown[] = []
  const spy = (async (input: any, init?: RequestInit) => {
    signals.push(init?.signal)
    return s.fetcher(input, init)
  }) as typeof fetch
  await ownsResource(s.env, spy, 1478, 42)
  assert.deepEqual([signals.length, new Set(signals).size], [3, 1])
})

test('a member with no access left is not looked up', async () => {
  const s = await ready()
  await post(s, 'unlock', { resourceId: 1478 })
  s.state.owned = true
  assert.deepEqual((await s.call('GET', '/api/supporter', { who: FRAN })).data.owned, [])
})
