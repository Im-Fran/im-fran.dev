import type { Env } from './env.ts'

export type Capture = { status: 'paid' | 'pending' | 'failed'; cents: number; currency: string; email: string }

const FAILED: Capture = { status: 'failed', cents: 0, currency: '', email: '' }

export async function api(env: Env, fetcher: typeof fetch) {
  if (env.PAYPAL_ENV !== 'live' && env.PAYPAL_ENV !== 'sandbox') throw new Error('PAYPAL_ENV must be live or sandbox')
  const base = env.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com'
  const res = await fetcher(`${base}/v1/oauth2/token`, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_SECRET}`)}` },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  })
  if (!res.ok) throw new Error(`PayPal token: ${res.status}`)
  const { access_token } = (await res.json()) as { access_token: string }

  return (path: string, method: 'GET' | 'POST', body?: unknown, requestId?: string) =>
    fetcher(`${base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${access_token}`,
        'content-type': 'application/json',
        prefer: 'return=representation',
        ...(requestId && { 'paypal-request-id': requestId }),
      },
      body: typeof body === 'string' || body === undefined ? body : JSON.stringify(body),
    })
}

// Issue codes and PayPal's debug id only: enough to diagnose, nothing about the donor.
export async function reason(res: Response) {
  const body = (await res.json().catch(() => ({}))) as { name?: string; debug_id?: string; details?: { issue: string }[] }
  const issues = body.details?.map((d) => d.issue).join(', ') || body.name
  return [res.status, issues, body.debug_id && `(debug_id ${body.debug_id})`].filter(Boolean).join(' ')
}

export async function createOrder(env: Env, fetcher: typeof fetch, cents: number, origin: string) {
  const call = await api(env, fetcher)
  const res = await call('/v2/checkout/orders', 'POST', {
    intent: 'CAPTURE',
    purchase_units: [{ description: 'Buy me a coffee', amount: { currency_code: 'USD', value: (cents / 100).toFixed(2) } }],
    payment_source: {
      paypal: {
        experience_context: {
          return_url: `${origin}/thanks`,
          cancel_url: `${origin}/`,
          user_action: 'PAY_NOW',
          shipping_preference: 'NO_SHIPPING',
        },
      },
    },
  }, crypto.randomUUID())
  if (!res.ok) throw new Error(`PayPal create order: ${await reason(res)}`)
  const data = (await res.json()) as { id: string; links: { rel: string; href: string }[] }
  const url = data.links.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href
  if (!url) throw new Error('PayPal create order: no approval link')
  return { id: data.id, url }
}

type PayPalOrder = {
  payer?: { email_address?: string }
  purchase_units?: { payments?: { captures?: { status: string; amount: { value: string; currency_code: string } }[] } }[]
}

const firstCapture = (order: PayPalOrder) => order.purchase_units?.[0]?.payments?.captures?.[0]

/** `captured`: the order was already captured (pending payment), so only read it. */
export async function captureOrder(env: Env, fetcher: typeof fetch, id: string, captured = false): Promise<Capture> {
  const call = await api(env, fetcher)
  const path = `/v2/checkout/orders/${encodeURIComponent(id)}`
  const read = async (res: Response) => {
    if (!res.ok) throw new Error(`PayPal order: ${res.status}`)
    return (await res.json()) as PayPalOrder
  }

  let order: PayPalOrder | undefined
  if (!captured) {
    const res = await call(`${path}/capture`, 'POST', {}, id)
    if (res.status === 422) {
      const { details } = (await res.json()) as { details?: { issue: string }[] }
      // Already captured (reload): read the order. Anything else: not approved or declined.
      if (!details?.some((d) => d.issue === 'ORDER_ALREADY_CAPTURED')) {
        console.warn(`order ${id} not captured: ${details?.map((d) => d.issue).join(', ')}`)
        return FAILED
      }
    } else {
      order = await read(res)
    }
  }
  if (!order || !firstCapture(order)) order = await read(await call(path, 'GET'))

  const capture = firstCapture(order)
  // The money may have moved: fail loudly so the page offers a retry instead of saying it failed.
  if (!capture) throw new Error(`PayPal order ${id}: no capture in the response`)
  return {
    status: capture.status === 'COMPLETED' ? 'paid' : capture.status === 'PENDING' ? 'pending' : 'failed',
    cents: Math.round(Number(capture.amount.value) * 100),
    currency: capture.amount.currency_code,
    email: order.payer?.email_address ?? '',
  }
}
