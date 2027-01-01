import type { Plugin } from './plugins.ts'

export const MIN_CENTS = 300
export const MAX_CENTS = 50_000
export const MAX_NAME = 40
export const MAX_MESSAGE = 280

export type Order = { cents: number; name: string; message: string; resourceId: number | null }

export function parseCents(raw: string): number | null {
  const v = raw.trim().replace(',', '.')
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(v)) return null
  const cents = Math.round(Number(v) * 100)
  return cents >= MIN_CENTS && cents <= MAX_CENTS ? cents : null
}

export function couponPercent(cents: number): 0 | 40 | 80 {
  if (cents >= 2000) return 80
  return cents >= 500 ? 40 : 0
}

export function parseOrder(body: unknown, plugins: Pick<Plugin, 'resourceId' | 'name'>[]): Order | { error: string } {
  if (typeof body !== 'object' || body === null) return { error: 'Invalid request.' }
  const { amount, name = '', message = '', resourceId } = body as Record<string, unknown>

  const cents = typeof amount === 'string' ? parseCents(amount) : null
  if (cents === null) return { error: 'Choose an amount between US$3 and US$500.' }
  if (typeof name !== 'string' || name.trim().length > MAX_NAME) return { error: `Name: ${MAX_NAME} characters at most.` }
  if (typeof message !== 'string' || message.trim().length > MAX_MESSAGE) {
    return { error: `Message: ${MAX_MESSAGE} characters at most.` }
  }

  let plugin: number | null = null
  if (couponPercent(cents)) {
    const found = plugins.find((p) => p.resourceId === resourceId)
    if (!found) return { error: 'Choose the plugin for your coupon.' }
    plugin = found.resourceId
  }
  return { cents, name: name.trim(), message: message.trim(), resourceId: plugin }
}

export function formatUsd(cents: number): string {
  return `US$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`
}

export type CoffeeSize = 'small' | 'medium' | 'large' | 'bag'

export function coffeeSize(cents: number): CoffeeSize {
  if (cents >= 2000) return 'bag'
  if (cents >= 1000) return 'large'
  return cents >= 500 ? 'medium' : 'small'
}
