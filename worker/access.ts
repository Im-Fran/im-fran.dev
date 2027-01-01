import { SUPER_PLUGINS } from '../shared/plugins.ts'
import { accountOf } from './account.ts'
import { alert, sendAccess } from './email.ts'
import type { Env } from './env.ts'
import { addBuyer, ownsResource } from './voxel.ts'

type Charge = { resource_id: number | null; unlocked_at: string | null; voided_at: string | null }

export async function accessOf(env: Env, discordId: string) {
  const { results } = await env.DB.prepare('SELECT resource_id, unlocked_at, voided_at FROM payments WHERE discord_id = ?')
    .bind(discordId)
    .all<Charge>()
  return {
    member: results.length > 0,
    available: results.filter((r) => r.resource_id === null && !r.voided_at).length,
    unlocked: results.flatMap((r) => (r.resource_id !== null && r.unlocked_at ? [r.resource_id] : [])),
    // Claimed, but nothing says voxel got it: the request was cut short. It can be finished.
    pending: results.flatMap((r) => (r.resource_id !== null && !r.unlocked_at && !r.voided_at ? [r.resource_id] : [])),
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

/** Spends the oldest free access on a plugin and adds the person as its buyer on voxel.shop. */
export async function unlock(env: Env, fetcher: typeof fetch, discordId: string, resourceId: unknown, now: Date) {
  const plugin = SUPER_PLUGINS.find((p) => p.resourceId === resourceId)
  if (!plugin) return { error: 'That plugin cannot be unlocked.', status: 400 }
  const { voxelUserId } = await accountOf(env, discordId)
  if (!voxelUserId) return { error: 'Link your voxel.shop account first.', status: 409 }
  const already = { error: `${plugin.name} is already unlocked.`, status: 409 }
  const failed = { error: 'voxel.shop did not answer. Please try again.', status: 502 }
  // An access refunded before it was delivered must not block the plugin for another one.
  await env.DB.prepare('UPDATE payments SET resource_id = NULL WHERE discord_id = ? AND resource_id = ? AND unlocked_at IS NULL AND voided_at IS NOT NULL')
    .bind(discordId, plugin.resourceId)
    .run()
  const { unlocked, pending, available } = await accessOf(env, discordId)
  if (unlocked.includes(plugin.resourceId)) return already

  // Sandbox money is free, so it must not buy a real plugin (same rule as the coffee coupons).
  const real = env.PAYPAL_ENV === 'live' || env.SANDBOX_COUPONS === 'true'
  const owns = (userId = voxelUserId) => ownsResource(env, fetcher, plugin.resourceId, userId)
  const at = now.toISOString()
  // `unlocked_at` is only written once voxel has the buyer: until then the unlock is unfinished.
  const done = () =>
    env.DB.prepare('UPDATE payments SET unlocked_at = ? WHERE discord_id = ? AND resource_id = ? AND unlocked_at IS NULL')
      .bind(at, discordId, plugin.resourceId)
      .run()

  if (pending.includes(plugin.resourceId)) {
    // Only one request at a time. A claim this old was cut short: voxel calls time out long before.
    const stale = new Date(now.getTime() - 2 * 60_000).toISOString()
    const lease = await env.DB.prepare(
      'UPDATE payments SET claimed_at = ? WHERE discord_id = ? AND resource_id = ? AND unlocked_at IS NULL AND (claimed_at IS NULL OR claimed_at < ?)',
    )
      .bind(at, discordId, plugin.resourceId, stale)
      .run()
    if (!lease.meta.changes) return { error: `${plugin.name} is still being unlocked. Try again in a couple of minutes.`, status: 409 }
    // The access is already set aside, so a failure here just leaves it to be retried.
    // Only for the account it was started with, so one access never reaches two accounts.
    const claimed = await env.DB.prepare('SELECT voxel_user_id FROM payments WHERE discord_id = ? AND resource_id = ?')
      .bind(discordId, plugin.resourceId)
      .first<{ voxel_user_id: number }>()
    try {
      if (real && !(await owns(claimed!.voxel_user_id))) await addBuyer(env, fetcher, plugin.resourceId, claimed!.voxel_user_id)
    } catch (error) {
      console.error('unlock not finished', error)
      await env.DB.prepare('UPDATE payments SET claimed_at = NULL WHERE discord_id = ? AND resource_id = ?').bind(discordId, plugin.resourceId).run()
      return failed
    }
    await done()
    return null
  }

  const none = { error: 'You have no access left to use.', status: 409 }
  // Before asking voxel: the linked account is not proven, so only who could unlock gets an answer.
  if (!available) return none
  try {
    if (real && (await owns())) {
      // Bought it already: show it as unlocked in a row of its own, so no access is spent.
      await env.DB.prepare("INSERT INTO payments (subscription_id, paid_at, discord_id, resource_id, unlocked_at, emailed_at) VALUES ('owned', ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), discordId, plugin.resourceId, at, at)
        .run()
      return null
    }
    const claim = await env.DB.prepare(
      `UPDATE payments SET resource_id = ?, voxel_user_id = ?, claimed_at = ?
       WHERE rowid = (SELECT rowid FROM payments WHERE discord_id = ? AND resource_id IS NULL AND voided_at IS NULL ORDER BY paid_at LIMIT 1)`,
    )
      .bind(plugin.resourceId, voxelUserId, at, discordId)
      .run()
    if (!claim.meta.changes) return none
  } catch (error) {
    // Another tab got there first.
    if (String(error).includes('UNIQUE')) return already
    throw error
  }

  try {
    if (real) await addBuyer(env, fetcher, plugin.resourceId, voxelUserId)
  } catch (error) {
    // The answer can get lost after voxel did add the buyer: then the access is spent.
    // ponytail: if this check fails too, the access is released and the owner is told.
    if (!(await owns().catch(() => false))) {
      await env.DB.prepare('UPDATE payments SET resource_id = NULL WHERE discord_id = ? AND resource_id = ? AND unlocked_at IS NULL')
        .bind(discordId, plugin.resourceId)
        .run()
      await alert(env, 'Plugin unlock needs attention', `Could not add voxel.shop user ${voxelUserId} to ${plugin.name} (Discord ${discordId}): ${error}`)
      return { error: 'voxel.shop did not answer. Your access was not used.', status: 502 }
    }
  }
  await done()
  return null
}

/** The Super plugins the linked account already has on voxel.shop, among those not unlocked here. */
export async function ownedOn(env: Env, fetcher: typeof fetch, voxelUserId: number, skip: number[]) {
  const owned = await Promise.all(
    SUPER_PLUGINS.filter((p) => !skip.includes(p.resourceId)).map(async ({ resourceId }) => {
      try {
        return (await ownsResource(env, fetcher, resourceId, voxelUserId)) ? resourceId : null
      } catch (error) {
        console.error('owned plugins not checked', error)
        return null
      }
    }),
  )
  return owned.filter((id) => id !== null)
}
