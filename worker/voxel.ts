import type { Env } from './env.ts'

// A POST that carries the API key. Never include the request in an error.
async function call(env: Env, fetcher: typeof fetch, action: string, fields: Record<string, string>) {
  const res = await fetcher(`https://api.voxel.shop/v1/${action}`, {
    method: 'POST',
    body: new URLSearchParams({ api_key: env.VOXEL_API_KEY, ...fields }),
    signal: AbortSignal.timeout(20_000),
  })
  const data = (await res.json()) as { response?: { success?: boolean | string; resource?: { purchaseValid?: boolean | string } } }
  if (String(data.response?.success) !== 'true') throw new Error(`voxel.shop ${action} failed: ${res.status}`)
  return data.response!
}

const buyer = (resourceId: number, userId: number) => ({ resource_id: String(resourceId), user_id: String(userId) })

export async function ownsResource(env: Env, fetcher: typeof fetch, resourceId: number, userId: number) {
  const { resource } = await call(env, fetcher, 'getResourceUserData', buyer(resourceId, userId))
  return String(resource?.purchaseValid) === 'true' || String(resource?.purchaseValid) === '1'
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
