import { sendPending } from './access.ts'
import type { Env } from './env.ts'
import type { User } from './session.ts'
import { getUserId } from './voxel.ts'

type Row = { display_name: string | null; email: string | null; voxel_user_id: number | null; voxel_username: string | null }

export async function accountOf(env: Env, discordId: string) {
  const row = await env.DB.prepare('SELECT * FROM accounts WHERE discord_id = ?').bind(discordId).first<Row>()
  return {
    displayName: row?.display_name ?? null,
    email: row?.email ?? null,
    voxelUsername: row?.voxel_username ?? null,
    voxelUserId: row?.voxel_user_id ?? null,
  }
}

const field = (body: unknown, name: string) => {
  const value = (body as Record<string, unknown> | null)?.[name]
  return typeof value === 'string' ? value.trim() : ''
}

export async function saveAccount(request: Request, env: Env, user: User) {
  const body = await request.json().catch(() => null)
  const displayName = field(body, 'displayName')
  const email = field(body, 'email')
  if (!displayName || displayName.length > 40) return { error: 'Your name must have 1 to 40 characters.', status: 400 }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter a valid email address.', status: 400 }
  await env.DB.prepare(
    `INSERT INTO accounts (discord_id, display_name, email) VALUES (?, ?, ?)
     ON CONFLICT (discord_id) DO UPDATE SET display_name = excluded.display_name, email = excluded.email`,
  )
    .bind(user.id, displayName, email)
    .run()
  await sendPending(env, user.id)
  return null
}

export async function linkVoxel(request: Request, env: Env, fetcher: typeof fetch, user: User) {
  const username = field(await request.json().catch(() => null), 'username')
  if (!username || username.length > 50) return { error: 'Enter your voxel.shop username.', status: 400 }
  const found = await getUserId(fetcher, username)
  if (!found) return { error: 'We could not find that voxel.shop username.', status: 404 }
  await env.DB.prepare(
    `INSERT INTO accounts (discord_id, voxel_user_id, voxel_username) VALUES (?, ?, ?)
     ON CONFLICT (discord_id) DO UPDATE SET voxel_user_id = excluded.voxel_user_id, voxel_username = excluded.voxel_username`,
  )
    .bind(user.id, found.id, found.username)
    .run()
  return null
}
