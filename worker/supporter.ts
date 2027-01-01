import { entitles, paidUntil } from '../shared/supporter.ts'
import { accessOf, ownedOn, sendPending, unlock } from './access.ts'
import { accountOf, linkVoxel, saveAccount } from './account.ts'
import { authorizeUrl, exchangeCode, joinGuild, sendWelcome, setRole } from './discord.ts'
import { alert } from './email.ts'
import type { Env } from './env.ts'
import { addGrant, endGrant, isGrant, listGrants, recordMonths } from './grants.ts'
import { api } from './paypal.ts'
import { cookie, readSession, SESSION_SECONDS, signSession, type User } from './session.ts'
import { cancelSubscription, createSubscription, getSubscription } from './subscriptions.ts'

export type Row = {
  id: string
  discord_id: string
  status: string
  paid_until: string | null
  has_role: number
  revoked_at: string | null
  welcomed_at: string | null
  checked_at: string
  created_at: string
}

const SETTINGS = [
  'DISCORD_CLIENT_ID',
  'DISCORD_CLIENT_SECRET',
  'DISCORD_BOT_TOKEN',
  'DISCORD_GUILD_ID',
  'DISCORD_SUPPORTER_ROLE_ID',
  'DISCORD_SUPPORTER_CHANNEL_ID',
  'PAYPAL_PLAN_ID',
  'PAYPAL_WEBHOOK_ID',
  'SESSION_SECRET',
] as const

export const configured = (env: Env) => SETTINGS.every((name) => env[name])

const DAY = 24 * 60 * 60 * 1000
const ago = (now: Date, days: number) => new Date(now.getTime() - days * DAY).toISOString()

export const find = (env: Env, id: string) => env.DB.prepare('SELECT * FROM subscriptions WHERE id = ?').bind(id).first<Row>()

export const rowsOf = async (env: Env, discordId: string) =>
  (await env.DB.prepare('SELECT * FROM subscriptions WHERE discord_id = ? ORDER BY created_at, id').bind(discordId).all<Row>()).results

// Two tabs can end in two subscriptions. The older one stays, if PayPal agrees it is still running.
async function cancelIfSecond(env: Env, fetcher: typeof fetch, row: Row) {
  const older = (await rowsOf(env, row.discord_id)).filter(
    (r) => r.status === 'ACTIVE' && !r.revoked_at && (r.created_at < row.created_at || (r.created_at === row.created_at && r.id < row.id)),
  )
  for (const other of older) {
    if ((await getSubscription(env, fetcher, other.id))?.status !== 'ACTIVE') continue
    await cancelSubscription(env, fetcher, row.id)
    const claim = await env.DB.prepare("UPDATE subscriptions SET status = 'CANCELLED' WHERE id = ? AND status = 'ACTIVE'").bind(row.id).run()
    if (claim.meta.changes) await alert(env, 'Duplicate Supporter subscription', `Discord ${row.discord_id} paid twice. ${row.id} was cancelled: refund it in PayPal. ${other.id} stays.`)
    return
  }
}

// Due again in an hour, without getting ahead of everyone else in the queue.
const retryNextRun = (env: Env, id: string, now: Date) =>
  env.DB.prepare('UPDATE subscriptions SET checked_at = ? WHERE id = ?').bind(ago(now, 23 / 24), id).run()

// Writes down what Discord was just told. A refund can land while it was being told to grant:
// then take the role back, even if the refund's own run left nothing in `has_role`.
async function settle(env: Env, fetcher: typeof fetch, id: string, discordId: string, rows: Row[], now: Date) {
  for (const r of rows) {
    await env.DB.prepare('UPDATE subscriptions SET has_role = ? WHERE id = ?').bind(entitles(r, now) ? 1 : 0, r.id).run()
  }
  if (!rows.some((r) => entitles(r, now)) || (await rowsOf(env, discordId)).some((r) => entitles(r, now))) return true
  await applyRole(env, fetcher, id, discordId, now, true)
  return false
}

// Gives or takes the role according to every subscription of the person, then welcomes them once.
async function applyRole(env: Env, fetcher: typeof fetch, id: string, discordId: string, now: Date, granted = false) {
  const rows = await rowsOf(env, discordId)
  const wanted = rows.some((r) => entitles(r, now))
  if (!wanted && !granted && !rows.some((r) => r.has_role)) return
  try {
    await setRole(env, fetcher, discordId, wanted)
  } catch (error) {
    // Leaving the server is normal: the daily review or signing in again brings the role back.
    if (wanted && String(error).includes('10007')) return
    await retryNextRun(env, id, now)
    const claim = await env.DB.prepare('UPDATE subscriptions SET alerted_at = ? WHERE id = ? AND (alerted_at IS NULL OR alerted_at <= ?)')
      .bind(now.toISOString(), id, ago(now, 1))
      .run()
    if (claim.meta.changes) {
      await alert(env, 'Supporter role needs attention', `Could not ${wanted ? 'add' : 'remove'} the role of Discord ${discordId} (${id}): ${error}`)
    }
    return
  }
  if (!(await settle(env, fetcher, id, discordId, rows, now)) || !wanted) return

  // Claim before sending so two simultaneous requests cannot both welcome.
  const claim = await env.DB.prepare(
    `UPDATE subscriptions SET welcomed_at = ? WHERE id = ?
     AND NOT EXISTS (SELECT 1 FROM subscriptions WHERE discord_id = ? AND welcomed_at IS NOT NULL)`,
  )
    .bind(now.toISOString(), id, discordId)
    .run()
  if (!claim.meta.changes) return
  try {
    await sendWelcome(env, fetcher, discordId)
  } catch (error) {
    console.error('welcome not sent', error)
    await env.DB.prepare('UPDATE subscriptions SET welcomed_at = NULL WHERE id = ?').bind(id).run()
    await retryNextRun(env, id, now)
  }
}

/** Makes the row and the Discord role match what PayPal says. Safe to repeat and to run out of order. */
export async function sync(env: Env, fetcher: typeof fetch, id: string, now = new Date()): Promise<Row | null> {
  // Given by hand: there is nothing to ask PayPal.
  if (isGrant(id)) {
    const grant = await find(env, id)
    if (!grant) return null
    await env.DB.prepare('UPDATE subscriptions SET checked_at = ? WHERE id = ?').bind(now.toISOString(), id).run()
    await recordMonths(env, id, { ...grant, paid_until: grant.paid_until! }, now)
    await applyRole(env, fetcher, id, grant.discord_id, now)
    await sendPending(env, grant.discord_id)
    return find(env, id)
  }
  const sub = await getSubscription(env, fetcher, id)
  if (!sub || !/^\d{17,20}$/.test(sub.custom_id ?? '')) return null
  // Only new rows are held to the current plan and price: a plan change must not orphan who already pays.
  if ((sub.plan_id !== env.PAYPAL_PLAN_ID || sub.plan_overridden) && !(await find(env, id))) return null

  await env.DB.prepare(
    `INSERT INTO subscriptions (id, discord_id, status, paid_until, checked_at, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET status = excluded.status,
       paid_until = COALESCE(excluded.paid_until, subscriptions.paid_until), checked_at = excluded.checked_at`,
  )
    .bind(id, sub.custom_id, sub.status, paidUntil(sub.billing_info?.last_payment?.time), now.toISOString(), now.toISOString())
    .run()

  const row = (await find(env, id))!
  const email = sub.subscriber?.email_address
  if (email) {
    await env.DB.prepare(
      'INSERT INTO accounts (discord_id, email) VALUES (?, ?) ON CONFLICT (discord_id) DO UPDATE SET email = COALESCE(accounts.email, excluded.email)',
    )
      .bind(row.discord_id, email)
      .run()
  }
  const paidAt = sub.billing_info?.last_payment?.time
  if (paidAt) {
    // revoked_at is read inside the insert: a refund can land at any moment.
    await env.DB.prepare(
      'INSERT OR IGNORE INTO payments (subscription_id, paid_at, discord_id, voided_at) VALUES (?1, ?2, ?3, (SELECT revoked_at FROM subscriptions WHERE id = ?1))',
    )
      .bind(id, paidAt, row.discord_id)
      .run()
  }
  if (row.status === 'ACTIVE') await cancelIfSecond(env, fetcher, row)
  await applyRole(env, fetcher, id, row.discord_id, now)
  await sendPending(env, row.discord_id)
  return find(env, id)
}

// Voids the refunded charge, or the latest one if PayPal does not say which. A plugin already unlocked
// with it stays, and the mark keeps the access from coming back if that unlock fails. Picks the same
// row every time, so a repeated notice does no harm.
async function voidAccess(env: Env, id: string, chargedAt: string | undefined, now: Date) {
  const charge = await env.DB.prepare(
    `SELECT paid_at FROM payments WHERE subscription_id = ?1
     AND (?2 IS NULL OR abs(julianday(paid_at) - julianday(?2)) < 2)
     ORDER BY abs(julianday(paid_at) - julianday(?2)), paid_at DESC LIMIT 1`,
  )
    .bind(id, chargedAt ?? null)
    .first<{ paid_at: string }>()
  if (!charge) {
    if (chargedAt) await alert(env, 'Refunded charge has no access on record', `${id} was refunded for ${chargedAt}, and no access matches that date. Check it in D1.`)
    return
  }
  await env.DB.prepare('UPDATE payments SET voided_at = ? WHERE subscription_id = ? AND paid_at = ? AND voided_at IS NULL')
    .bind(now.toISOString(), id, charge.paid_at)
    .run()
}

/** Refund or chargeback: the paid period is void. */
export async function revoke(env: Env, fetcher: typeof fetch, id: string, now = new Date(), chargedAt?: string) {
  const mark = () =>
    env.DB.prepare('UPDATE subscriptions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').bind(now.toISOString(), id).run()
  if (!(await find(env, id)) && !(await sync(env, fetcher, id, now))) return
  const first = (await mark()).meta.changes
  await voidAccess(env, id, chargedAt, now)
  if (first) {
    const { discord_id } = (await find(env, id))!
    await alert(env, 'Supporter refund or chargeback', `${id} (Discord ${discord_id}) was refunded or charged back. It loses its role and is cancelled.`)
    await applyRole(env, fetcher, id, discord_id, now)
  }
  // If this fails, PayPal retries the webhook.
  await cancelSubscription(env, fetcher, id)
  await sync(env, fetcher, id, now)
}

const BATCH = 10 // ponytail: about 240 subscriptions a day; raise it (or page) past that

export async function reconcile(env: Env, fetcher: typeof fetch = fetch, now = new Date()) {
  if (!configured(env)) return
  const at = now.toISOString()
  const { results } = await env.DB.prepare(
    `SELECT id FROM subscriptions
     WHERE (has_role = 1 AND paid_until <= ?1)
        OR (checked_at <= ?2
            AND NOT (status = 'APPROVAL_PENDING' AND created_at <= ?3)
            AND NOT (status IN ('CANCELLED', 'EXPIRED', 'GRANT') AND has_role = 0 AND COALESCE(paid_until, '') <= ?1))
     ORDER BY (has_role = 1 AND paid_until <= ?1) DESC, checked_at
     LIMIT ?4`,
  )
    .bind(at, ago(now, 1), ago(now, 3), BATCH)
    .all<{ id: string }>()

  for (const { id } of results) {
    try {
      // Mark first, so one broken row cannot hold the front of the queue.
      await env.DB.prepare('UPDATE subscriptions SET checked_at = ? WHERE id = ?').bind(at, id).run()
      await sync(env, fetcher, id, now)
    } catch (error) {
      console.error('reconcile', id, error)
    }
  }
  await sendPending(env)
}

const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })

const setCookie = (name: string, value: string, seconds: number) =>
  `${name}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${seconds}`

function redirect(to: string, ...cookies: string[]) {
  const headers = new Headers({ location: to, 'cache-control': 'no-store' })
  for (const value of cookies) headers.append('set-cookie', value)
  return new Response(null, { status: 302, headers })
}

async function callback(env: Env, fetcher: typeof fetch, request: Request, origin: string) {
  const query = new URL(request.url).searchParams
  const code = query.get('code')
  const state = query.get('state')
  const failed = () => redirect(`${origin}/supporter?error=signin`, setCookie('state', '', 0))
  if (!code || !state || cookie(request.headers.get('cookie'), 'state') !== state) return failed()
  let signedIn
  try {
    signedIn = await exchangeCode(env, fetcher, code, `${origin}/api/auth/callback`)
  } catch (error) {
    console.error('sign-in', error)
    return failed()
  }
  try {
    await joinGuild(env, fetcher, signedIn.user.id, signedIn.accessToken)
  } catch (error) {
    console.error('join server', error) // the role step will report it if they are really missing
  }
  const session = await signSession(signedIn.user, env.SESSION_SECRET!, new Date())
  return redirect(`${origin}/supporter`, setCookie('session', session, SESSION_SECONDS), setCookie('state', '', 0))
}

async function view(env: Env, fetcher: typeof fetch, user: User) {
  const now = new Date()
  const all = await rowsOf(env, user.id)
  const rows = all.filter((r) => entitles(r, now))
  const active = rows.find((r) => r.status === 'ACTIVE')
  const row = active ?? rows.sort((a, b) => (b.paid_until ?? '').localeCompare(a.paid_until ?? ''))[0]
  const account = await accountOf(env, user.id)
  const access = await accessOf(env, user.id)
  // Only for who can still unlock: the linked account is not proven to be theirs.
  const owned = access.available && account.voxelUserId ? await ownedOn(env, fetcher, account.voxelUserId, [...access.unlocked, ...access.pending]) : []
  return {
    user,
    ...access,
    owned,
    account: { displayName: account.displayName ?? user.name, email: account.email ?? '', voxelUsername: account.voxelUsername },
    status: active
      ? 'active'
      : row
        ? row.status === 'GRANT'
          ? 'gift'
          : 'cancelled'
        : all.some((r) => r.status === 'ACTIVE' && !r.revoked_at)
          ? 'pending' // approved, first payment not confirmed
          : all.at(-1)?.status === 'SUSPENDED'
            ? 'suspended'
            : 'none',
    // With grants queued one after another, the last one says when it all ends.
    until: (row?.status === 'GRANT' ? all.filter((r) => r.status === 'GRANT').map((r) => r.paid_until!).sort().at(-1) : row?.paid_until) ?? null,
    roleOk: !row || rows.some((r) => r.has_role),
  }
}

// What is stale and can still change gets read again. The id in the URL counts only if it is theirs.
// `strict`: a row that cannot be read throws, so that nobody subscribes twice on old information.
async function refresh(env: Env, fetcher: typeof fetch, user: User, returned: string | null, strict: boolean) {
  const now = new Date()
  const ids = new Set(
    (await rowsOf(env, user.id))
      .filter((r) => {
        if (r.id === returned) return true
        if (r.checked_at > new Date(now.getTime() - 60_000).toISOString()) return false
        if (r.status === 'APPROVAL_PENDING') return r.created_at > ago(now, 3)
        return !['CANCELLED', 'EXPIRED'].includes(r.status) || Boolean(r.has_role) || entitles(r, now)
      })
      .map((r) => r.id),
  )
  for (const id of ids) {
    try {
      await sync(env, fetcher, id)
    } catch (error) {
      if (strict) throw error
      console.error('refresh', id, error)
    }
  }
}

const MAX_ATTEMPTS = 5 // unapproved checkouts per day

async function subscribe(env: Env, fetcher: typeof fetch, user: User, origin: string) {
  await refresh(env, fetcher, user, null, true)
  const rows = await rowsOf(env, user.id)
  if (rows.some((r) => r.status === 'ACTIVE' || entitles(r, new Date()))) {
    return reply({ error: 'You already have a subscription. Reload the page to see it.' }, 409)
  }
  const dayAgo = ago(new Date(), 1)
  if (rows.filter((r) => r.status === 'APPROVAL_PENDING' && r.created_at > dayAgo).length >= MAX_ATTEMPTS) {
    return reply({ error: 'Too many attempts. Please try again tomorrow.' }, 429)
  }
  for (const r of rows.filter((r) => r.status === 'SUSPENDED')) await cancelSubscription(env, fetcher, r.id)
  const { id, url } = await createSubscription(env, fetcher, user.id, origin)
  const at = new Date().toISOString()
  await env.DB.prepare('INSERT INTO subscriptions (id, discord_id, status, checked_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, user.id, 'APPROVAL_PENDING', at, at)
    .run()
  return reply({ url })
}

async function cancel(env: Env, fetcher: typeof fetch, user: User) {
  const active = (await rowsOf(env, user.id)).filter((r) => r.status === 'ACTIVE')
  if (!active.length) return reply({ error: 'You have no active subscription.' }, 404)
  for (const r of active) {
    // Read the last payment before cancelling, so the paid period is on record.
    await sync(env, fetcher, r.id)
    await cancelSubscription(env, fetcher, r.id)
    await sync(env, fetcher, r.id)
  }
  return reply(await view(env, fetcher, user))
}

// The role can be lost in Discord (left the server, removed by hand): ask PayPal again and put it back.
// ponytail: no cooldown; only paid-up accounts get past the first line. Add one if it is abused.
async function recheck(env: Env, fetcher: typeof fetch, user: User) {
  const paidUp = async (now: Date) => (await rowsOf(env, user.id)).filter((r) => entitles(r, now))
  for (const r of await paidUp(new Date())) await sync(env, fetcher, r.id)
  // One clock reading to grant and to record it: a period ending in between must stay on record for the cron.
  const now = new Date()
  const rows = await paidUp(now)
  if (rows.length) {
    try {
      await setRole(env, fetcher, user.id, true)
    } catch (error) {
      if (!String(error).includes('10007')) throw error
      return reply({ error: 'You are not in my Discord server. Sign out and sign in again to rejoin.' }, 409)
    }
    await settle(env, fetcher, rows[0].id, user.id, rows, now)
  }
  return reply(await view(env, fetcher, user))
}

type Event = { event_type?: string; resource?: { id?: string; billing_agreement_id?: string; sale_id?: string } }

async function webhook(env: Env, fetcher: typeof fetch, request: Request) {
  const header = (name: string) => request.headers.get(`paypal-${name}`) ?? ''
  // Without them it cannot be genuine: refuse before spending calls on it.
  if (['auth-algo', 'cert-url', 'transmission-id', 'transmission-sig', 'transmission-time'].some((n) => !header(n))) {
    return reply({ error: 'Invalid signature.' }, 400)
  }
  const raw = await request.text()
  let event: Event
  try {
    event = JSON.parse(raw)
  } catch {
    return reply({ error: 'Invalid request.' }, 400)
  }
  const call = await api(env, fetcher)
  const signed = JSON.stringify({
    auth_algo: header('auth-algo'),
    cert_url: header('cert-url'),
    transmission_id: header('transmission-id'),
    transmission_sig: header('transmission-sig'),
    transmission_time: header('transmission-time'),
    webhook_id: env.PAYPAL_WEBHOOK_ID,
  })
  // The event goes in as the bytes received: re-serialising it can break the signature.
  const check = await call('/v1/notifications/verify-webhook-signature', 'POST', `${signed.slice(0, -1)},"webhook_event":${raw}}`)
  if (!check.ok) throw new Error(`PayPal verify webhook: ${check.status}`)
  if (((await check.json()) as { verification_status?: string }).verification_status !== 'SUCCESS') {
    return reply({ error: 'Invalid signature.' }, 400)
  }

  const type = event.event_type ?? ''
  const resource = event.resource ?? {}
  const refunded = type === 'PAYMENT.SALE.REFUNDED' || type === 'PAYMENT.SALE.REVERSED'
  let id = type.startsWith('BILLING.SUBSCRIPTION.') ? resource.id : resource.billing_agreement_id

  // Refunds and reversals do not always say which subscription, and never when the refunded charge
  // was made: go through the sale.
  let chargedAt: string | undefined
  if (refunded) {
    type Sale = { sale_id?: string; billing_agreement_id?: string; create_time?: string }
    const read = async (path: string) => {
      const res = await call(path, 'GET')
      if (res.status === 404) return {} as Sale
      if (!res.ok) throw new Error(`PayPal ${path}: ${res.status}`)
      return (await res.json()) as Sale
    }
    let sale = resource.sale_id
    if (!sale && type === 'PAYMENT.SALE.REFUNDED') sale = (await read(`/v1/payments/refund/${encodeURIComponent(resource.id ?? '')}`)).sale_id
    else sale ??= resource.id
    if (sale) {
      const charge = await read(`/v1/payments/sale/${encodeURIComponent(sale)}`)
      id ??= charge.billing_agreement_id
      chargedAt = charge.create_time
    }
    if (!id) {
      await alert(env, 'Unmatched PayPal refund', `${type} ${resource.id} could not be matched to a subscription. Check it in PayPal and remove the role by hand if needed.`)
    }
  }
  if (id) {
    if (refunded) await revoke(env, fetcher, id, new Date(), chargedAt)
    else await sync(env, fetcher, id)
  }
  return reply({ ok: true })
}

// Anyone else is told there is nothing here.
async function admin(request: Request, env: Env, fetcher: typeof fetch, name: string, user: User | null) {
  if (!env.ADMIN_DISCORD_ID || user?.id !== env.ADMIN_DISCORD_ID) return reply({ error: 'Not found.' }, 404)
  const now = new Date()
  const list = async () => reply({ grants: await listGrants(env, now) })
  if (name === 'GET /api/admin/grants') return list()
  const body = await request.json().catch(() => null)
  if (name === 'POST /api/admin/grants') {
    const added = await addGrant(env, body, now)
    if ('error' in added) return reply(added, 400)
    await sync(env, fetcher, added.id, now)
    return list()
  }
  if (name === 'POST /api/admin/grants/end') {
    const id = String((body as { id?: unknown } | null)?.id ?? '')
    if (!(await endGrant(env, id, now))) return reply({ error: 'That grant is not running.' }, 404)
    await sync(env, fetcher, id, now)
    return list()
  }
  return null
}

/** The supporter routes, or null for anything else. */
export async function route(request: Request, env: Env, fetcher: typeof fetch): Promise<Response | null> {
  const { pathname, searchParams, origin: requestOrigin } = new URL(request.url)
  if (!/^\/api\/(auth|supporter|paypal|admin)(\/|$)/.test(pathname)) return null
  if (!configured(env)) return reply({ error: 'Supporter subscriptions are not available yet.' }, 503)
  const name = `${request.method} ${pathname}`
  const origin = env.SITE_URL || requestOrigin

  if (name === 'GET /api/auth/discord') {
    const state = crypto.randomUUID()
    return redirect(authorizeUrl(env, `${origin}/api/auth/callback`, state), setCookie('state', state, 600))
  }
  if (name === 'GET /api/auth/callback') return callback(env, fetcher, request, origin)
  if (name === 'POST /api/paypal/webhook') return webhook(env, fetcher, request)

  if (request.method === 'POST' && request.headers.get('origin') !== origin) return reply({ error: 'Forbidden.' }, 403)
  if (name === 'POST /api/auth/logout') {
    const res = reply({ user: null })
    res.headers.append('set-cookie', setCookie('session', '', 0))
    return res
  }
  const user = await readSession(request.headers.get('cookie'), env.SESSION_SECRET!, new Date())
  if (pathname.startsWith('/api/admin/')) return admin(request, env, fetcher, name, user)
  if (name === 'GET /api/supporter') {
    if (!user) return reply({ user: null })
    await refresh(env, fetcher, user, searchParams.get('subscription_id'), false)
    return reply(await view(env, fetcher, user))
  }
  if (name === 'POST /api/supporter/subscribe') return user ? subscribe(env, fetcher, user, origin) : reply({ error: 'Sign in first.' }, 401)
  if (name === 'POST /api/supporter/cancel') return user ? cancel(env, fetcher, user) : reply({ error: 'Sign in first.' }, 401)
  if (name === 'POST /api/supporter/account' || name === 'POST /api/supporter/voxel') {
    if (!user) return reply({ error: 'Sign in first.' }, 401)
    const failed = pathname.endsWith('/voxel') ? await linkVoxel(request, env, fetcher, user) : await saveAccount(request, env, user)
    return failed ? reply({ error: failed.error }, failed.status) : reply(await view(env, fetcher, user))
  }
  if (name === 'POST /api/supporter/unlock') {
    if (!user) return reply({ error: 'Sign in first.' }, 401)
    const body = (await request.json().catch(() => null)) as { resourceId?: unknown } | null
    const failed = await unlock(env, fetcher, user.id, body?.resourceId, new Date())
    return failed ? reply({ error: failed.error }, failed.status) : reply(await view(env, fetcher, user))
  }
  if (name === 'POST /api/supporter/recheck') return user ? recheck(env, fetcher, user) : reply({ error: 'Sign in first.' }, 401)
  return null
}
