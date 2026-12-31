import type { Env } from './env.ts'
import type { User } from './session.ts'

const BASE = 'https://discord.com/api/v10'
const AGENT = 'DiscordBot (https://im-fran.dev, 1.0)'

export const authorizeUrl = (env: Env, redirectUri: string, state: string) =>
  `https://discord.com/oauth2/authorize?${new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID!,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: 'identify guilds.join',
    state,
  })}`

// The status and Discord's error code only: never a token.
async function fail(what: string, res: Response): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as { code?: number; error?: string }
  throw new Error(`Discord ${what}: ${res.status} ${body.code ?? body.error ?? ''}`.trim())
}

export async function exchangeCode(env: Env, fetcher: typeof fetch, code: string, redirectUri: string) {
  const res = await fetcher(`${BASE}/oauth2/token`, {
    method: 'POST',
    headers: { 'user-agent': AGENT },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID!,
      client_secret: env.DISCORD_CLIENT_SECRET!,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    }),
  })
  if (!res.ok) await fail('token', res)
  const { access_token } = (await res.json()) as { access_token: string }
  const me = await fetcher(`${BASE}/users/@me`, { headers: { authorization: `Bearer ${access_token}`, 'user-agent': AGENT } })
  if (!me.ok) await fail('user', me)
  const data = (await me.json()) as { id: string; username: string; global_name?: string | null }
  const user: User = { id: data.id, name: data.global_name ?? data.username }
  return { user, accessToken: access_token }
}

const bot = (env: Env, fetcher: typeof fetch, method: string, path: string, body?: unknown) =>
  fetcher(`${BASE}${path}`, {
    method,
    headers: { authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'content-type': 'application/json', 'user-agent': AGENT },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

export async function joinGuild(env: Env, fetcher: typeof fetch, userId: string, accessToken: string) {
  const res = await bot(env, fetcher, 'PUT', `/guilds/${env.DISCORD_GUILD_ID}/members/${userId}`, { access_token: accessToken })
  if (!res.ok) await fail('join', res) // 201 added, 204 already there
}

export async function setRole(env: Env, fetcher: typeof fetch, userId: string, on: boolean) {
  const path = `/guilds/${env.DISCORD_GUILD_ID}/members/${userId}/roles/${env.DISCORD_SUPPORTER_ROLE_ID}`
  const res = await bot(env, fetcher, on ? 'PUT' : 'DELETE', path)
  if (!res.ok && !(!on && res.status === 404)) await fail(on ? 'add role' : 'remove role', res)
}

export async function sendWelcome(env: Env, fetcher: typeof fetch, userId: string) {
  const res = await bot(env, fetcher, 'POST', `/channels/${env.DISCORD_SUPPORTER_CHANNEL_ID}/messages`, {
    content: `Welcome <@${userId}>, our newest Supporter! ☕`,
    allowed_mentions: { users: [userId] },
  })
  if (!res.ok) await fail('welcome', res)
}
