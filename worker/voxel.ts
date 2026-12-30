import type { Env } from './env.ts'

// https://voxel.shop/wiki/api. Creating an existing code again only modifies it, so retries are safe.
export async function addCoupon(env: Env, fetcher: typeof fetch, resourceId: number, code: string, percent: number) {
  const res = await fetcher('https://api.voxel.shop/v1/addCouponCode/', {
    method: 'POST',
    body: new URLSearchParams({
      api_key: env.VOXEL_API_KEY,
      resource_id: String(resourceId),
      coupon: code,
      percent: String(percent),
      max_uses: '1',
    }),
  })
  const data = (await res.json()) as { response?: { success?: boolean | string } }
  // Never include the request in the error: it carries the API key.
  if (String(data.response?.success) !== 'true') throw new Error(`voxel.shop addCouponCode failed: ${res.status}`)
}
