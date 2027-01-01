// Fakes of the Worker's bindings and of PayPal, Discord and voxel.shop, shared by the tests.
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { Env } from './env.ts'
import { handle } from './index.ts'
import { signSession } from './session.ts'

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })
export const FRAN = '100000000000000001'
export const SIGNED = Object.fromEntries(
  ['auth-algo', 'cert-url', 'transmission-id', 'transmission-sig', 'transmission-time'].map((n) => [`paypal-${n}`, 't1']),
)

type Sub = { status: string; custom_id: string; plan_id: string; billing_info?: { last_payment?: { time: string } }; subscriber?: { email_address: string } }

export function setup() {
  const sqlite = new DatabaseSync(':memory:')
  for (const file of ['0002_subscriptions', '0003_panel', '0004_grants']) {
    sqlite.exec(readFileSync(new URL(`../migrations/${file}.sql`, import.meta.url), 'utf8'))
  }
  const state = {
    subs: new Map<string, Sub>(),
    discord: [] as string[],
    mails: [] as { to: string; subject: string; text: string }[],
    cancelled: [] as string[],
    roleDown: false,
    welcomeDown: false,
    broken: '',
    owned: false,
    otherBuyers: 0,
    listDown: false,
    sales: {} as Record<string, { create_time: string }>,
    voxelDown: false,
    granted: [] as string[],
    buyers: [] as string[],
    signature: 'SUCCESS',
    verifyBody: '',
    memberGone: false,
    cancelDown: false,
    refund: {} as Record<string, unknown>,
    created: undefined as any,
    authorized: '',
    beforeGrant: undefined as undefined | (() => Promise<unknown>),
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
    EMAIL: { send: async (mail) => void state.mails.push(mail) },
    PAYPAL_CLIENT_ID: 'id',
    PAYPAL_SECRET: 'secret',
    VOXEL_API_KEY: 'key',
    PAYPAL_ENV: 'sandbox',
    MAIL_FROM: 'coffee@example.com',
    NOTIFY_EMAIL: 'owner@example.com',
    DISCORD_CLIENT_ID: 'client',
    DISCORD_CLIENT_SECRET: 'client-secret',
    DISCORD_BOT_TOKEN: 'bot',
    DISCORD_GUILD_ID: 'guild',
    DISCORD_SUPPORTER_ROLE_ID: 'role',
    DISCORD_SUPPORTER_CHANNEL_ID: 'channel',
    PAYPAL_PLAN_ID: 'P-PLAN',
    PAYPAL_WEBHOOK_ID: 'WH',
    SESSION_SECRET: 'session-secret',
  }

  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    if (url.endsWith('/v1/oauth2/token')) return json({ access_token: 't' })
    if (url === 'https://api.voxel.shop/v1/listBuyers') {
      if (state.listDown) return json({ response: { success: false } })
      // Pages of one buyer; `fran` (42) comes after the others, when they own it.
      const all = [...Array.from({ length: state.otherBuyers }, (_, i) => 1000 + i), ...(state.owned ? [42] : [])]
      const start = Number((init!.body as URLSearchParams).get('start'))
      const buyers = all.slice(start, start + 1).map((userID) => ({ userID, valid: true }))
      return json({ response: { success: true, buyers, more: start + 1 < all.length, next_start: start + 1 } })
    }
    if (url === 'https://api.voxel.shop/v1/addBuyer') {
      if (state.voxelDown) return json({ response: { success: false } })
      state.granted.push((init!.body as URLSearchParams).get('resource_id')!)
      state.buyers.push((init!.body as URLSearchParams).get('user_id')!)
      return json({ response: { success: true } })
    }
    if (url.startsWith('https://api.voxel.shop/v1/getUserId?')) {
      const found = new URL(url).searchParams.get('username') === 'fran'
      return json({ response: found ? { success: true, user: { id: 42, username: 'Fran' } } : { success: false } })
    }
    const found = url.match(/\/v1\/billing\/subscriptions\/([^/]+)(\/cancel)?$/)
    if (found) {
      const [, id, cancel] = found
      if (id === state.broken) return json({}, 500)
      const sub = state.subs.get(id)
      if (!sub) return json({}, 404)
      if (!cancel) return json({ id, ...sub })
      if (sub.status === 'CANCELLED') return json({}, 422)
      if (state.cancelDown) return json({}, 500)
      state.cancelled.push(id)
      sub.status = 'CANCELLED'
      return new Response(null, { status: 204 })
    }
    if (url.endsWith('/v1/notifications/verify-webhook-signature')) {
      state.verifyBody = String(init?.body)
      return json({ verification_status: state.signature })
    }
    if (url.endsWith('/v1/billing/subscriptions')) {
      state.created = JSON.parse(String(init?.body))
      return json({ id: 'I-NEW', links: [{ rel: 'approve', href: 'https://paypal.test/approve' }] }, 201)
    }
    const sale = state.sales[url.split('/v1/payments/sale/')[1]]
    if (sale) return json(sale)
    if (url.endsWith('/v1/payments/sale/SALE1')) return json({ billing_agreement_id: 'I-1' })
    if (url.includes('/v1/payments/refund/')) return json(state.refund)
    if (url.includes('/v1/payments/sale/')) return json({}, 404)
    if (url.endsWith('/oauth2/token')) return json({ access_token: 'user-token' })
    if (url.endsWith('/users/@me')) return json({ id: FRAN, username: 'fran', global_name: 'Fran' })
    if (url.startsWith('https://discord.com/')) {
      const path = url.replace('https://discord.com/api/v10', '')
      if (path.includes('/roles/') && state.memberGone) return json({ code: 10007 }, 404)
      if (path.includes('/roles/') && state.roleDown) return json({ code: 50013 }, 403)
      if (path.includes('/messages') && state.welcomeDown) return json({ code: 50001 }, 403)
      const hook = method === 'PUT' && path.includes('/roles/') ? state.beforeGrant : undefined
      if (hook) {
        state.beforeGrant = undefined
        await hook()
      }
      state.discord.push(`${method} ${path}`)
      return new Response(null, { status: 204 })
    }
    throw new Error(`unexpected ${url}`)
  }) as typeof fetch

  const add = (id: string, status = 'ACTIVE', paid = '2027-01-05T00:00:00Z', who = FRAN, email?: string) =>
    state.subs.set(id, { status, custom_id: who, plan_id: 'P-PLAN', billing_info: { last_payment: { time: paid } }, ...(email && { subscriber: { email_address: email } }) })
  const row = (id: string) => sqlite.prepare('SELECT * FROM subscriptions WHERE id = ?').get(id) as any
  const welcomes = () => state.discord.filter((c) => c.includes('/messages')).length
  const roles = () => state.discord.filter((c) => c.includes('/roles/')).map((c) => c.split(' ')[0])
  // `who`: send that person's session cookie. `origin: null`: no Origin header.
  const call = async (
    method: string,
    path: string,
    { who, origin = 'https://site.test', body, headers = {} }: { who?: string; origin?: string | null; body?: string; headers?: Record<string, string> } = {},
  ) => {
    const all: Record<string, string> = { ...headers }
    if (who) all.cookie = `session=${await signSession({ id: who, name: 'fran' }, env.SESSION_SECRET!, new Date())}`
    if (origin) all.origin = origin
    const res = await handle(new Request(`https://site.test${path}`, { method, headers: all, body }), env, fetcher)
    const text = await res.text()
    return { status: res.status, data: text ? JSON.parse(text) : null, headers: res.headers }
  }
  const hook = (event_type: string, resource: unknown) =>
    call('POST', '/api/paypal/webhook', {
      origin: null,
      body: JSON.stringify({ event_type, resource }),
      headers: SIGNED,
    })
  return { env, fetcher, state, sqlite, add, row, welcomes, roles, call, hook }
}

// Route tests run on the real clock.
