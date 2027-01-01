// Supporter subscriptions given by hand (cash, gifts): rows that PayPal knows nothing about.
import { addMonths } from '../shared/supporter.ts'
import type { Env } from './env.ts'

export const isGrant = (id: string) => id.startsWith('M-')

type Grant = { discord_id: string; paid_until: string; created_at: string }

/** Records the months that have started, each worth one access. Safe to repeat. */
export async function recordMonths(env: Env, id: string, { discord_id, paid_until, created_at }: Grant, now: Date) {
  for (let month = 0; ; month++) {
    const start = addMonths(created_at, month)
    if (start > now.toISOString() || start >= paid_until) return
    await env.DB.prepare('INSERT OR IGNORE INTO payments (subscription_id, paid_at, discord_id) VALUES (?, ?, ?)').bind(id, start, discord_id).run()
  }
}

type Row = { id: string; discord_id: string; paid_until: string; created_at: string; note: string | null; display_name: string | null }

export async function listGrants(env: Env, now: Date) {
  const { results } = await env.DB.prepare(
    `SELECT s.id, s.discord_id, s.paid_until, s.created_at, s.note, a.display_name FROM subscriptions s
     LEFT JOIN accounts a ON a.discord_id = s.discord_id WHERE s.status = ? ORDER BY s.created_at DESC, s.id LIMIT 200`,
  )
    .bind('GRANT')
    .all<Row>()
  return results.map((r) => ({
    id: r.id,
    discordId: r.discord_id,
    name: r.display_name,
    startsAt: r.created_at,
    until: r.paid_until,
    note: r.note ?? '',
    live: r.paid_until > now.toISOString(),
  }))
}

/** The new row's id, or why there is none. */
export async function addGrant(env: Env, body: unknown, now: Date): Promise<{ id: string } | { error: string }> {
  const { discordId, months, note = '', email = '' } = (body ?? {}) as Record<string, unknown>
  if (typeof discordId !== 'string' || !/^\d{17,20}$/.test(discordId)) return { error: 'A Discord ID has 17 to 20 digits.' }
  if (typeof months !== 'number' || !Number.isInteger(months) || months < 1 || months > 24) return { error: 'Choose 1 to 24 months.' }
  if (typeof note !== 'string' || note.trim().length > 100) return { error: 'The note can have up to 100 characters.' }
  const address = typeof email === 'string' ? email.trim() : null
  if (address === null || (address && (address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)))) return { error: 'Enter a valid email address.' }

  if (address) {
    await env.DB.prepare('INSERT INTO accounts (discord_id, email) VALUES (?, ?) ON CONFLICT (discord_id) DO UPDATE SET email = COALESCE(accounts.email, excluded.email)')
      .bind(discordId, address)
      .run()
  }
  // One given while another still runs waits for it.
  const running = await env.DB.prepare("SELECT MAX(paid_until) AS until FROM subscriptions WHERE discord_id = ? AND status = 'GRANT' AND paid_until > ?")
    .bind(discordId, now.toISOString())
    .first<{ until: string | null }>()
  const start = running?.until ?? now.toISOString()
  const id = `M-${crypto.randomUUID()}`
  await env.DB.prepare("INSERT INTO subscriptions (id, discord_id, status, paid_until, note, checked_at, created_at) VALUES (?, ?, 'GRANT', ?, ?, ?, ?)")
    .bind(id, discordId, addMonths(start, months), note.trim(), now.toISOString(), start)
    .run()
  return { id }
}

/** False if there is no such grant still running. */
export async function endGrant(env: Env, id: string, now: Date) {
  const { meta } = await env.DB.prepare("UPDATE subscriptions SET paid_until = ?1 WHERE id = ?2 AND status = 'GRANT' AND paid_until > ?1")
    .bind(now.toISOString(), id)
    .run()
  return meta.changes > 0
}
