import { couponPercent, parseOrder } from '../shared/coffee.ts'
import { PLUGINS } from '../shared/plugins.ts'
import { notifyOwner, sendThanks } from './email.ts'
import type { Env } from './env.ts'
import { captureOrder, createOrder } from './paypal.ts'
import { reconcile, route as supporter } from './supporter.ts'
import { addCoupon } from './voxel.ts'

type Donation = {
  order_id: string
  status: string
  amount_cents: number
  resource_id: number | null
  coupon_code: string | null
  coupon_created_at: string | null
  email: string | null
  email_sent_at: string | null
}

const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store' } })

const now = () => new Date().toISOString()

function couponCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // 32 symbols: no modulo bias, no 0/O or 1/I
  const bytes = crypto.getRandomValues(new Uint8Array(10))
  return 'COFFEE-' + Array.from(bytes, (b) => alphabet[b % 32]).join('')
}

async function start(request: Request, env: Env, fetcher: typeof fetch) {
  const order = parseOrder(await request.json().catch(() => null), PLUGINS)
  if ('error' in order) return reply(order, 400)

  const origin = env.SITE_URL || new URL(request.url).origin
  const { id, url } = await createOrder(env, fetcher, order.cents, origin)
  await env.DB.prepare(
    `INSERT INTO donations (order_id, amount_cents, name, message, resource_id, coupon_code, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, order.cents, order.name, order.message, order.resourceId, couponPercent(order.cents) ? couponCode() : null, now())
    .run()
  return reply({ url })
}

// Creates the coupon and sends the email, skipping whatever is already done, so a reload retries the rest.
async function fulfill(env: Env, fetcher: typeof fetch, donation: Donation) {
  const { order_id: id, coupon_code: code } = donation
  const percent = couponPercent(donation.amount_cents)
  const plugin = PLUGINS.find((p) => p.resourceId === donation.resource_id)?.name ?? null

  let created = Boolean(donation.coupon_created_at)
  if (percent && !created) {
    try {
      // Sandbox money is free, so it must not buy a real discount. The code shown then does not exist.
      if (env.PAYPAL_ENV === 'live' || env.SANDBOX_COUPONS === 'true') {
        await addCoupon(env, fetcher, donation.resource_id!, code!, percent)
      }
      await env.DB.prepare('UPDATE donations SET coupon_created_at = ? WHERE order_id = ?').bind(now(), id).run()
      created = true
    } catch (error) {
      await notifyOwner(env, id, `Could not create the ${percent}% coupon ${code}: ${error}`)
    }
  }

  let emailed = Boolean(donation.email_sent_at)
  if (!emailed && donation.email && (!percent || created)) {
    // Claim before sending so two simultaneous requests cannot both send.
    const claim = await env.DB.prepare('UPDATE donations SET email_sent_at = ? WHERE order_id = ? AND email_sent_at IS NULL')
      .bind(now(), id)
      .run()
    emailed = true
    if (claim.meta.changes) {
      try {
        await sendThanks(env, donation.email, percent ? { code: code!, percent, plugin: plugin ?? 'your plugin' } : null)
      } catch (error) {
        emailed = false
        await env.DB.prepare('UPDATE donations SET email_sent_at = NULL WHERE order_id = ?').bind(id).run()
        await notifyOwner(env, id, `Could not send the thank-you email: ${error}`)
      }
    }
  }

  return { status: 'paid', percent, coupon: created ? code : null, plugin, emailed }
}

async function capture(request: Request, env: Env, fetcher: typeof fetch) {
  const body = (await request.json().catch(() => null)) as { token?: unknown } | null
  const token = typeof body?.token === 'string' ? body.token : ''
  const find = () => env.DB.prepare('SELECT * FROM donations WHERE order_id = ?').bind(token).first<Donation>()

  let donation = await find()
  if (!donation) return reply({ error: 'We could not find that order.' }, 404)

  const nothing = { percent: 0, coupon: null, plugin: null, emailed: false }
  if (donation.status !== 'paid') {
    const result = await captureOrder(env, fetcher, token, donation.status === 'pending')
    if (result.status === 'failed') return reply({ status: 'failed', ...nothing })

    if (result.status === 'paid' && (result.cents !== donation.amount_cents || result.currency !== 'USD')) {
      await notifyOwner(env, token, `Paid ${result.cents} cents ${result.currency}, expected ${donation.amount_cents} cents USD.`)
      return reply({ status: 'failed', ...nothing })
    }
    await env.DB.prepare("UPDATE donations SET status = ?, email = ? WHERE order_id = ? AND status != 'paid'")
      .bind(result.status, result.email, token)
      .run()
    if (result.status === 'pending') return reply({ status: 'pending', ...nothing })
    donation = (await find())!
  }
  return reply(await fulfill(env, fetcher, donation))
}

const PAGE_SIZE = 10

async function wall(request: Request, env: Env) {
  const visible = 'FROM donations WHERE status = ? AND hidden = 0'
  const totals = (await env.DB.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(amount_cents), 0) AS totalCents ${visible}`)
    .bind('paid')
    .first<{ count: number; totalCents: number }>())!

  const pages = Math.max(1, Math.ceil(totals.count / PAGE_SIZE))
  const asked = Number(new URL(request.url).searchParams.get('page'))
  const page = Number.isInteger(asked) && asked > 0 ? Math.min(asked, pages) : 1
  const { results } = await env.DB.prepare(
    `SELECT name, message, amount_cents AS cents, created_at AS createdAt ${visible}
     ORDER BY created_at DESC, order_id LIMIT ? OFFSET ?`,
  )
    .bind('paid', PAGE_SIZE, (page - 1) * PAGE_SIZE)
    .all<{ name: string; message: string; cents: number; createdAt: string }>()
  return reply({ ...totals, page, pages, entries: results.map((r) => ({ ...r, name: r.name || 'Anonymous' })) })
}

export async function handle(request: Request, env: Env, fetcher: typeof fetch = fetch): Promise<Response> {
  const route = `${request.method} ${new URL(request.url).pathname}`
  try {
    if (route === 'POST /api/coffee') return await start(request, env, fetcher)
    if (route === 'POST /api/coffee/capture') return await capture(request, env, fetcher)
    if (route === 'GET /api/wall') return await wall(request, env)
    if (route === 'GET /api/version') return reply({ version: env.VERSION ?? 'local', environment: env.ENVIRONMENT ?? 'local' })
    return (await supporter(request, env, fetcher)) ?? reply({ error: 'Not found.' }, 404)
  } catch (error) {
    console.error(route, error)
    return reply({ error: 'Something went wrong. Please try again.' }, 502)
  }
}

export default {
  fetch: (request: Request, env: Env, ctx: { waitUntil(work: Promise<unknown>): void }) => {
    const response = handle(request, env)
    // Finish the work (a claimed access, an email being sent) even if the visitor leaves.
    ctx.waitUntil(response)
    return response
  },
  scheduled: (_event: unknown, env: Env) => reconcile(env),
}
