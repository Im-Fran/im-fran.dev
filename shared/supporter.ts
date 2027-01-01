export const PRICE_LABEL = 'US$8.99/month'

/** Calendar months later, clamped to the month end: Jan 31 + 1 -> Feb 28, not Mar 3. */
export function addMonths(iso: string, months: number): string {
  const date = new Date(iso)
  const day = date.getUTCDate()
  date.setUTCMonth(date.getUTCMonth() + months)
  if (date.getUTCDate() !== day) date.setUTCDate(0)
  return date.toISOString()
}

/** PayPal drops the next billing date on cancel, so the paid period is counted from the last payment. */
export const paidUntil = (lastPayment: string | null | undefined): string | null => (lastPayment ? addMonths(lastPayment, 1) : null)

export function entitles(row: { status: string; paid_until: string | null; revoked_at: string | null; created_at?: string }, now: Date): boolean {
  if (row.revoked_at) return false
  // A grant queued behind another has not started yet.
  if (row.status === 'GRANT' && row.created_at! > now.toISOString()) return false
  // ACTIVE alone is not enough: something must have been paid. A renewal being retried keeps the role.
  return row.paid_until !== null && (row.status === 'ACTIVE' || row.paid_until > now.toISOString())
}
