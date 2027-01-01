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
  // Supporter subscriptions. All nine must be set, or the feature stays off.
  DISCORD_CLIENT_ID?: string
  DISCORD_CLIENT_SECRET?: string
  DISCORD_BOT_TOKEN?: string
  DISCORD_GUILD_ID?: string
  DISCORD_SUPPORTER_ROLE_ID?: string
  DISCORD_SUPPORTER_CHANNEL_ID?: string
  PAYPAL_PLAN_ID?: string
  PAYPAL_WEBHOOK_ID?: string
  SESSION_SECRET?: string
  /** Discord ID of who may give subscriptions by hand. Unset: nobody. */
  ADMIN_DISCORD_ID?: string
}
