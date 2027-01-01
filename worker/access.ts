import { sendAccess } from './email.ts'
import type { Env } from './env.ts'

type Charge = { resource_id: number | null; voided_at: string | null }

export async function accessOf(env: Env, discordId: string) {
  const { results } = await env.DB.prepare('SELECT resource_id, voided_at FROM payments WHERE discord_id = ?').bind(discordId).all<Charge>()
  return {
    member: results.length > 0,
    available: results.filter((r) => r.resource_id === null && !r.voided_at).length,
    unlocked: results.flatMap((r) => (r.resource_id === null ? [] : [r.resource_id])),
  }
}

/** Emails each access that has not been announced yet, once there is an address for it. */
export async function sendPending(env: Env, discordId: string | null = null) {
  const { results } = await env.DB.prepare(
    `SELECT p.subscription_id, p.paid_at, p.discord_id, a.email FROM payments p JOIN accounts a ON a.discord_id = p.discord_id
     WHERE p.emailed_at IS NULL AND p.voided_at IS NULL AND a.email IS NOT NULL AND (?1 IS NULL OR p.discord_id = ?1)
     ORDER BY p.paid_at LIMIT 10`,
  )
    .bind(discordId)
    .all<{ subscription_id: string; paid_at: string; discord_id: string; email: string }>()

  for (const row of results) {
    const mark = (at: string | null, where = '') =>
      env.DB.prepare(`UPDATE payments SET emailed_at = ? WHERE subscription_id = ? AND paid_at = ? ${where}`).bind(at, row.subscription_id, row.paid_at).run()
    // Claim before sending so two simultaneous requests cannot both send.
    if (!(await mark(new Date().toISOString(), 'AND emailed_at IS NULL')).meta.changes) continue
    try {
      await sendAccess(env, row.email, (await accessOf(env, row.discord_id)).available)
    } catch (error) {
      console.error('access email not sent', error)
      await mark(null)
    }
  }
}
