// Creates the Supporter product, plan and webhook in PayPal, and prints their ids.
// Usage: PAYPAL_CLIENT_ID=… PAYPAL_SECRET=… node scripts/paypal-setup.mjs <sandbox|live> <siteUrl>
import { createInterface } from 'node:readline/promises'

const [mode, site] = process.argv.slice(2)
const { PAYPAL_CLIENT_ID: id, PAYPAL_SECRET: secret } = process.env
if (!['sandbox', 'live'].includes(mode) || !site?.startsWith('https://') || !id || !secret) {
  console.error('Usage: PAYPAL_CLIENT_ID=… PAYPAL_SECRET=… node scripts/paypal-setup.mjs <sandbox|live> <https://site>')
  process.exit(1)
}
const url = `${site.replace(/\/$/, '')}/api/paypal/webhook`

if (mode === 'live') {
  const ask = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await ask.question(`Create a US$8.99/month plan in LIVE PayPal, with a webhook at ${url}? [y/N] `)
  ask.close()
  if (answer.trim().toLowerCase() !== 'y') process.exit(1)
}

const base = mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com'

async function post(path, body, headers) {
  const res = await fetch(base + path, { method: 'POST', headers, body })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(data)}`)
  return data
}

const { access_token } = await post('/v1/oauth2/token', new URLSearchParams({ grant_type: 'client_credentials' }), {
  authorization: `Basic ${btoa(`${id}:${secret}`)}`,
})
const send = (path, body) =>
  post(path, JSON.stringify(body), { authorization: `Bearer ${access_token}`, 'content-type': 'application/json' })

const product = await send('/v1/catalogs/products', { name: 'Im-Fran Supporter', type: 'SERVICE' })
const plan = await send('/v1/billing/plans', {
  product_id: product.id,
  name: 'Supporter',
  billing_cycles: [
    {
      frequency: { interval_unit: 'MONTH', interval_count: 1 },
      tenure_type: 'REGULAR',
      sequence: 1,
      total_cycles: 0,
      pricing_scheme: { fixed_price: { value: '8.99', currency_code: 'USD' } },
    },
  ],
  payment_preferences: { auto_bill_outstanding: true, payment_failure_threshold: 1 },
})
console.log(`PAYPAL_PLAN_ID=${plan.id}`)

const events = [
  ...['ACTIVATED', 'UPDATED', 'RE-ACTIVATED', 'CANCELLED', 'SUSPENDED', 'EXPIRED', 'PAYMENT.FAILED'].map((e) => `BILLING.SUBSCRIPTION.${e}`),
  ...['COMPLETED', 'REFUNDED', 'REVERSED'].map((e) => `PAYMENT.SALE.${e}`),
]
const webhook = await send('/v1/notifications/webhooks', { url, event_types: events.map((name) => ({ name })) })
console.log(`PAYPAL_WEBHOOK_ID=${webhook.id}`)
