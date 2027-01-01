import type { Env } from './env.ts'

// voxel.shop sends most values as strings.
const yes = (value: unknown) => String(value) === 'true' || String(value) === '1'

type Answer = {
  success?: unknown
  buyers?: { userID: unknown; valid: unknown }[]
  more?: unknown
  next_start?: unknown
}

// A POST that carries the API key. Never include the request in an error.
async function call(env: Env, fetcher: typeof fetch, action: string, fields: Record<string, string>, signal = AbortSignal.timeout(20_000)) {
  const res = await fetcher(`https://api.voxel.shop/v1/${action}`, {
    method: 'POST',
    body: new URLSearchParams({ api_key: env.VOXEL_API_KEY, ...fields }),
    signal,
  })
  const data = (await res.json()) as { response?: Answer }
  if (!yes(data.response?.success)) throw new Error(`voxel.shop ${action} failed: ${res.status}`)
  return data.response!
}

const buyer = (resourceId: number, userId: number) => ({ resource_id: String(resourceId), user_id: String(userId) })

const MAX_PAGES = 50

/** Looks the person up among the buyers. Needs the key's "list resources & buyers" permission. */
export async function ownsResource(env: Env, fetcher: typeof fetch, resourceId: number, userId: number) {
  let start = '0'
  // For all pages together: an unlock must finish well within its 2-minute claim.
  const deadline = AbortSignal.timeout(20_000)
  // ponytail: reads the list page by page on every check; keep a copy in D1 if a plugin sells thousands.
  for (let page = 0; page < MAX_PAGES; page++) {
    const { buyers, more, next_start } = await call(env, fetcher, 'listBuyers', { resource_id: String(resourceId), start }, deadline)
    if (buyers?.some((b) => Number(b.userID) === userId && yes(b.valid))) return true
    if (!yes(more)) return false
    start = String(next_start)
  }
  // Not having looked at everyone is not the same as not finding them.
  throw new Error(`voxel.shop listBuyers: more than ${MAX_PAGES} pages for ${resourceId}`)
}

export async function addBuyer(env: Env, fetcher: typeof fetch, resourceId: number, userId: number) {
  await call(env, fetcher, 'addBuyer', buyer(resourceId, userId))
}

// https://voxel.shop/wiki/api. Creating an existing code again only modifies it, so retries are safe.
export async function addCoupon(env: Env, fetcher: typeof fetch, resourceId: number, code: string, percent: number) {
  await call(env, fetcher, 'addCouponCode/', { resource_id: String(resourceId), coupon: code, percent: String(percent), max_uses: '1' })
}

/** Null when there is no such user. The endpoint takes no key and does not prove who is asking. */
export async function getUserId(fetcher: typeof fetch, username: string) {
  const res = await fetcher(`https://api.voxel.shop/v1/getUserId?${new URLSearchParams({ username })}`)
  if (!res.ok) throw new Error(`voxel.shop getUserId failed: ${res.status}`)
  const data = (await res.json()) as { response?: { success?: boolean | string; user?: { id?: number | string; username?: string } } }
  const user = data.response?.user
  if (String(data.response?.success) !== 'true' || !Number(user?.id)) return null
  return { id: Number(user!.id), username: user!.username || username }
}
