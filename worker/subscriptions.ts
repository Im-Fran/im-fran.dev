import type { Env } from './env.ts'
import { api, reason } from './paypal.ts'

export type Subscription = {
  status: string
  custom_id?: string
  plan_id: string
  plan_overridden?: boolean
  billing_info?: { last_payment?: { time: string } }
  subscriber?: { email_address?: string }
}

const path = (id: string) => `/v1/billing/subscriptions/${encodeURIComponent(id)}`

export async function createSubscription(env: Env, fetcher: typeof fetch, discordId: string, origin: string) {
  const call = await api(env, fetcher)
  const res = await call('/v1/billing/subscriptions', 'POST', {
    plan_id: env.PAYPAL_PLAN_ID,
    custom_id: discordId,
    application_context: {
      brand_name: 'Im-Fran',
      user_action: 'SUBSCRIBE_NOW',
      shipping_preference: 'NO_SHIPPING',
      return_url: `${origin}/supporter`,
      cancel_url: `${origin}/supporter?checkout=cancelled`,
    },
  }, crypto.randomUUID())
  if (!res.ok) throw new Error(`PayPal create subscription: ${await reason(res)}`)
  const data = (await res.json()) as { id: string; links: { rel: string; href: string }[] }
  const url = data.links.find((l) => l.rel === 'approve')?.href
  if (!url) throw new Error('PayPal create subscription: no approval link')
  return { id: data.id, url }
}

export async function getSubscription(env: Env, fetcher: typeof fetch, id: string): Promise<Subscription | null> {
  const call = await api(env, fetcher)
  const res = await call(path(id), 'GET')
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`PayPal subscription: ${await reason(res)}`)
  return (await res.json()) as Subscription
}

export async function cancelSubscription(env: Env, fetcher: typeof fetch, id: string) {
  const call = await api(env, fetcher)
  const res = await call(`${path(id)}/cancel`, 'POST', { reason: 'Cancelled' })
  // 422: it is already over.
  if (!res.ok && res.status !== 422) throw new Error(`PayPal cancel subscription: ${await reason(res)}`)
}
