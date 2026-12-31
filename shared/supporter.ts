export const PRICE_LABEL = 'US$8.99/month'

/** PayPal drops the next billing date on cancel, so the paid period is counted from the last payment. */
export function paidUntil(lastPayment: string | null | undefined): string | null {
  if (!lastPayment) return null
  const date = new Date(lastPayment)
  const day = date.getUTCDate()
  date.setUTCMonth(date.getUTCMonth() + 1)
  if (date.getUTCDate() !== day) date.setUTCDate(0) // Jan 31 -> Feb 28, not Mar 3
  return date.toISOString()
}

export function entitles(row: { status: string; paid_until: string | null; revoked_at: string | null }, now: Date): boolean {
  if (row.revoked_at) return false
  // ACTIVE alone is not enough: something must have been paid. A renewal being retried keeps the role.
  return row.paid_until !== null && (row.status === 'ACTIVE' || row.paid_until > now.toISOString())
}
