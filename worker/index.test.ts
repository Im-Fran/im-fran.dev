import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { PLUGINS } from '../shared/plugins.ts'
import type { Env } from './env.ts'
import { handle } from './index.ts'

const plugin = PLUGINS[0]
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })

function setup() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(readFileSync(new URL('../migrations/0001_donations.sql', import.meta.url), 'utf8'))

  const state = {
    captureStatus: 'COMPLETED',
    value: undefined as string | undefined,
    currency: 'USD',
    voxelDown: false,
    mailDown: false,
    captured: false,
    ordered: '',
    orders: 0,
    calls: [] as string[],
    coupons: [] as URLSearchParams[],
    mails: [] as { to: string; subject: string; text: string }[],
    orderBody: undefined as any,
    minimalCapture: false,
    minimalGet: false,
    requests: [] as { url: string; headers: Record<string, string> }[],
  }

  const env: Env = {
    DB: {
      prepare: (sql) => ({
        bind: (...args: any[]) => ({
          first: async <T>() => (sqlite.prepare(sql).get(...args) as T) ?? null,
          all: async <T>() => ({ results: sqlite.prepare(sql).all(...args) as T[] }),
          run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
        }),
      }),
    },
    EMAIL: {
      send: async (mail) => {
        if (state.mailDown && mail.to !== 'owner@example.com') throw new Error('mail down')
        state.mails.push(mail)
      },
    },
    PAYPAL_CLIENT_ID: 'id',
    PAYPAL_SECRET: 'secret',
    VOXEL_API_KEY: 'key',
    PAYPAL_ENV: 'live',
    MAIL_FROM: 'coffee@example.com',
    NOTIFY_EMAIL: 'owner@example.com',
  }

  const captured = () => ({
    status: 'COMPLETED',
    payer: { email_address: 'donor@example.com' },
    purchase_units: [{ payments: { captures: [{ status: state.captureStatus, amount: { value: state.value ?? state.ordered, currency_code: state.currency } }] } }],
  })

  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    state.calls.push(url)
    state.requests.push({ url, headers: (init?.headers ?? {}) as Record<string, string> })
    if (url.endsWith('/v1/oauth2/token')) return json({ access_token: 't' })
    if (url.endsWith('/v2/checkout/orders')) {
      state.orderBody = JSON.parse(String(init?.body))
      state.ordered = state.orderBody.purchase_units[0].amount.value
      return json({ id: `ORDER${++state.orders}`, links: [{ rel: 'payer-action', href: 'https://paypal.test/approve' }] })
    }
    if (url.endsWith('/capture')) {
      if (state.captured) return json({ details: [{ issue: 'ORDER_ALREADY_CAPTURED' }] }, 422)
      state.captured = true
      return json(state.minimalCapture ? { id: 'ORDER1', status: 'COMPLETED' } : captured(), 201)
    }
    if (url.includes('/v2/checkout/orders/')) return json(state.minimalGet ? { status: 'COMPLETED' } : captured())
    if (url.includes('addCouponCode')) {
      if (state.voxelDown) return json({ response: { success: 'false' } })
      state.coupons.push(new URLSearchParams(String(init?.body)))
      return json({ response: { success: 'true' } })
    }
    throw new Error(`unexpected ${url}`)
  }) as typeof fetch

  const call = async (method: string, path: string, body?: unknown) => {
    const res = await handle(
      new Request(`https://site.test${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) }),
      env,
      fetcher,
    )
    return { status: res.status, data: (await res.json()) as any }
  }
  const order = (amount = '5', extra = {}) => call('POST', '/api/coffee', { amount, resourceId: plugin.resourceId, ...extra })
  const capture = (token = 'ORDER1') => call('POST', '/api/coffee/capture', { token })
  const sql = (query: string) => sqlite.prepare(query).all() as any[]
  return { env, state, call, order, capture, sql, sqlite }
}

const donorMails = (s: ReturnType<typeof setup>['state']) => s.mails.filter((m) => m.to === 'donor@example.com')

test('creates the order and returns the approval link', async () => {
  const { state, order, sql } = setup()
  assert.deepEqual((await order()).data, { url: 'https://paypal.test/approve' })
  const context = state.orderBody.payment_source.paypal.experience_context
  assert.equal(context.return_url, 'https://site.test/thanks')
  assert.equal(state.ordered, '5.00')
  assert.equal(sql('SELECT status FROM donations')[0].status, 'created')
})

test('rejects invalid input without calling PayPal', async () => {
  const { state, order, call } = setup()
  assert.equal((await order('2')).status, 400)
  assert.equal((await call('POST', '/api/coffee')).status, 400)
  assert.equal(state.calls.length, 0)
})

test('US$5 gets a single-use 40% coupon and one email', async () => {
  const { state, order, capture } = setup()
  await order()
  const { data } = await capture()
  assert.equal(data.status, 'paid')
  assert.equal(data.percent, 40)
  assert.equal(data.plugin, plugin.name)
  assert.match(data.coupon, /^COFFEE-[A-Z0-9]{10}$/)
  assert.equal(data.emailed, true)
  const sent = state.coupons[0]
  assert.deepEqual(
    [sent.get('api_key'), sent.get('resource_id'), sent.get('coupon'), sent.get('percent'), sent.get('max_uses')],
    ['key', String(plugin.resourceId), data.coupon, '40', '1'],
  )
  assert.ok(donorMails(state)[0].text.includes(data.coupon))
})

test('US$3 is only thanked, US$20 gets 80%', async () => {
  const small = setup()
  await small.order('3')
  assert.equal((await small.capture()).data.coupon, null)
  assert.equal(small.state.coupons.length, 0)
  assert.equal(donorMails(small.state).length, 1)

  const big = setup()
  await big.order('20')
  assert.equal((await big.capture()).data.percent, 80)
})

test('reloading or opening twice gives one coupon code and one email', async () => {
  const { state, order, capture } = setup()
  await order()
  const [a, b] = await Promise.all([capture(), capture()])
  const c = await capture()
  assert.deepEqual([a.data.status, b.data.status, c.data.status], ['paid', 'paid', 'paid'])
  assert.equal(new Set(state.coupons.map((p) => p.get('coupon'))).size, 1)
  assert.equal(donorMails(state).length, 1)
})

test('pending payment gets nothing until PayPal completes it', async () => {
  const { state, order, capture, call } = setup()
  await order()
  state.captureStatus = 'PENDING'
  assert.deepEqual([(await capture()).data.status, state.coupons.length, state.mails.length], ['pending', 0, 0])
  assert.equal((await call('GET', '/api/wall')).data.count, 0)
  state.captureStatus = 'COMPLETED'
  assert.equal((await capture()).data.status, 'paid')
})

for (const [label, patch] of [['amount', { value: '1.00' }], ['currency', { currency: 'CLP' }]] as const) {
  test(`${label} mismatch gives no reward and warns the owner`, async () => {
    const { state, order, capture, call } = setup()
    await order()
    Object.assign(state, patch)
    assert.equal((await capture()).data.status, 'failed')
    assert.equal(state.coupons.length, 0)
    assert.equal(donorMails(state).length, 0)
    assert.equal(state.mails[0].to, 'owner@example.com')
    assert.equal((await call('GET', '/api/wall')).data.count, 0)
  })
}

test('unknown token is a 404 with no PayPal call', async () => {
  const { state, capture } = setup()
  assert.equal((await capture('NOPE')).status, 404)
  assert.equal(state.calls.length, 0)
})

test('voxel.shop down: stays paid, owner warned, reload retries', async () => {
  const { state, order, capture, sql } = setup()
  await order()
  state.voxelDown = true
  const first = (await capture()).data
  assert.deepEqual([first.status, first.coupon, first.emailed], ['paid', null, false])
  assert.equal(sql('SELECT status FROM donations')[0].status, 'paid')
  assert.equal(state.mails[0].to, 'owner@example.com')
  state.voxelDown = false
  const second = (await capture()).data
  assert.ok(second.coupon && second.emailed)
  assert.equal(donorMails(state).length, 1)
})

test('email down: coupon still shown, reload resends once', async () => {
  const { state, order, capture } = setup()
  await order()
  state.mailDown = true
  const first = (await capture()).data
  assert.ok(first.coupon)
  assert.equal(first.emailed, false)
  state.mailDown = false
  assert.equal((await capture()).data.emailed, true)
  assert.equal(donorMails(state).length, 1)
})

test('wall shows visible paid donations with amounts and totals, never emails', async () => {
  const { state, order, capture, call, sqlite } = setup()
  await order('5', { message: 'hello' })
  await capture()
  state.captured = false
  await order('3', { name: 'Unpaid' })
  const { data } = await call('GET', '/api/wall')
  assert.deepEqual([data.count, data.totalCents, data.entries.length], [1, 500, 1])
  assert.deepEqual(Object.keys(data.entries[0]).sort(), ['cents', 'createdAt', 'message', 'name'])
  assert.deepEqual([data.entries[0].name, data.entries[0].message, data.entries[0].cents], ['Anonymous', 'hello', 500])
  sqlite.exec('UPDATE donations SET hidden = 1')
  assert.deepEqual((await call('GET', '/api/wall')).data, { count: 0, totalCents: 0, page: 1, pages: 1, entries: [] })
})

test('the wall is paginated ten by ten, newest first, with totals for every coffee', async () => {
  const { call, sqlite } = setup()
  const insert = sqlite.prepare(
    "INSERT INTO donations (order_id, status, amount_cents, name, message, created_at) VALUES (?, 'paid', 300, ?, '', ?)",
  )
  for (let i = 0; i < 23; i++) insert.run(`O${i}`, `donor ${i}`, `2026-01-01T00:00:${String(i).padStart(2, '0')}Z`)

  const first = (await call('GET', '/api/wall')).data
  assert.deepEqual([first.count, first.totalCents, first.page, first.pages, first.entries.length], [23, 6900, 1, 3, 10])
  assert.equal(first.entries[0].name, 'donor 22')

  const last = (await call('GET', '/api/wall?page=3')).data
  assert.deepEqual([last.page, last.entries.length, last.entries.at(-1).name], [3, 3, 'donor 0'])
})

test('a bad page number falls back to a real page', async () => {
  const { call } = setup()
  for (const page of ['0', '-1', 'abc', '1.5', '999', '']) {
    const { status, data } = await call('GET', `/api/wall?page=${page}`)
    assert.deepEqual([status, data.page, data.pages], [200, 1, 1], page)
  }
})

test('PayPal writes are idempotent and ask for the full representation', async () => {
  const { state, order, capture } = setup()
  await order()
  await capture()
  const header = (suffix: string) => state.requests.find((r) => r.url.endsWith(suffix))!.headers
  assert.ok(header('/v2/checkout/orders')['paypal-request-id'])
  assert.equal(header('/capture').prefer, 'return=representation')
})

test('a capture response without captures is read back from the order', async () => {
  const { state, order, capture } = setup()
  await order()
  state.minimalCapture = true
  assert.equal((await capture()).data.status, 'paid')
})

test('no capture anywhere is a retryable error, not a failed payment', async () => {
  const { state, order, capture, sql } = setup()
  await order()
  state.minimalCapture = state.minimalGet = true
  assert.equal((await capture()).status, 502)
  assert.equal(sql('SELECT status FROM donations')[0].status, 'created')
  state.minimalGet = false
  assert.equal((await capture()).data.status, 'paid')
})

test('a pending order is read, not captured again', async () => {
  const { state, order, capture } = setup()
  await order()
  state.captureStatus = 'PENDING'
  await capture()
  state.calls.length = 0
  state.captureStatus = 'COMPLETED'
  assert.equal((await capture()).data.status, 'paid')
  assert.ok(!state.calls.some((url) => url.endsWith('/capture')))
})

test('sandbox payments create no real coupon unless asked to', async () => {
  const off = setup()
  off.env.PAYPAL_ENV = 'sandbox'
  await off.order()
  assert.match((await off.capture()).data.coupon, /^COFFEE-/)
  assert.equal(off.state.coupons.length, 0)

  const on = setup()
  Object.assign(on.env, { PAYPAL_ENV: 'sandbox', SANDBOX_COUPONS: 'true' })
  await on.order()
  await on.capture()
  assert.equal(on.state.coupons.length, 1)
})

test('an unknown PAYPAL_ENV is refused', async () => {
  const { env, state, order } = setup()
  Object.assign(env, { PAYPAL_ENV: 'production' })
  assert.equal((await order()).status, 502)
  assert.equal(state.calls.length, 0)
})

test('reports the deployed version and environment', async () => {
  const { env, call } = setup()
  assert.deepEqual((await call('GET', '/api/version')).data, { version: 'local', environment: 'local' })
  Object.assign(env, { VERSION: '1.2.3', ENVIRONMENT: 'production' })
  assert.deepEqual((await call('GET', '/api/version')).data, { version: '1.2.3', environment: 'production' })
})

test('a rejected order logs why PayPal refused it', async (t) => {
  const { env } = setup()
  const logged = t.mock.method(console, 'error', () => {})
  const fetcher = (async (input: string | URL | Request) =>
    String(input).endsWith('/v1/oauth2/token')
      ? json({ access_token: 't' })
      : json({ name: 'UNPROCESSABLE_ENTITY', debug_id: 'abc123', details: [{ issue: 'PAYEE_ACCOUNT_RESTRICTED' }] }, 422)) as typeof fetch
  const res = await handle(new Request('https://site.test/api/coffee', { method: 'POST', body: '{"amount":"3"}' }), env, fetcher)
  assert.equal(res.status, 502)
  assert.match(String(logged.mock.calls[0].arguments[1]), /422 PAYEE_ACCOUNT_RESTRICTED \(debug_id abc123\)/)
})
