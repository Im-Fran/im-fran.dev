// Only the parts of the Cloudflare bindings we use, so tests can fake them.
export type Statement = {
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<{ meta: { changes: number } }>
}

export type Env = {
  DB: { prepare(sql: string): { bind(...values: unknown[]): Statement } }
  EMAIL: { send(mail: { from: string; to: string; subject: string; text: string }): Promise<unknown> }
  PAYPAL_CLIENT_ID: string
  PAYPAL_SECRET: string
  VOXEL_API_KEY: string
  PAYPAL_ENV: 'sandbox' | 'live'
  MAIL_FROM: string
  NOTIFY_EMAIL: string
  /** Set to "true" to create real voxel.shop coupons from sandbox payments. */
  SANDBOX_COUPONS?: string
  /** Set by the deploy pipeline. */
  VERSION?: string
  ENVIRONMENT?: string
  /** Public origin for PayPal to return to. Only needed when it differs from the request's (local dev). */
  SITE_URL?: string
}
