export type User = { id: string; name: string }

export const SESSION_SECONDS = 30 * 24 * 60 * 60

const encoder = new TextEncoder()
const key = (secret: string) =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromBase64 = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

export async function signSession(user: User, secret: string, now: Date) {
  const body = toBase64(encoder.encode(JSON.stringify({ id: user.id, name: user.name, exp: now.getTime() + SESSION_SECONDS * 1000 })))
  const mac = await crypto.subtle.sign('HMAC', await key(secret), encoder.encode(body))
  return `${body}.${toBase64(new Uint8Array(mac))}`
}

export const cookie = (header: string | null, name: string) =>
  header?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1) ?? null

export async function readSession(header: string | null, secret: string, now: Date): Promise<User | null> {
  const [body, mac] = cookie(header, 'session')?.split('.') ?? []
  if (!body || !mac) return null
  try {
    if (!(await crypto.subtle.verify('HMAC', await key(secret), fromBase64(mac), encoder.encode(body)))) return null
    const data = JSON.parse(new TextDecoder().decode(fromBase64(body))) as User & { exp: number }
    return data.exp > now.getTime() ? { id: data.id, name: data.name } : null
  } catch {
    return null // not base64 or not JSON
  }
}
