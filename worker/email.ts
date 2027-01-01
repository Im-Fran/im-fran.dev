import type { Env } from './env.ts'

export async function sendThanks(env: Env, to: string, coupon: { code: string; percent: number; plugin: string } | null) {
  const gift = coupon
    ? `\n\nHere is your ${coupon.percent}% off coupon for ${coupon.plugin} on voxel.shop (single use):\n\n${coupon.code}`
    : ''
  await env.EMAIL.send({
    from: env.MAIL_FROM,
    to,
    subject: 'Thanks for the coffee ☕',
    text: `Thank you for the coffee! It really means a lot.${gift}\n\n— Im-Fran`,
  })
}

export async function sendAccess(env: Env, to: string, available: number) {
  await env.EMAIL.send({
    from: env.MAIL_FROM,
    to,
    subject: 'You have a plugin to unlock',
    text: `Thank you for being a Supporter! This month's payment gives you a free Super plugin, yours forever.

You have ${available} ${available === 1 ? 'access' : 'accesses'} to use: ${env.SITE_URL || 'https://im-fran.dev'}/supporter#access

Already own every Super plugin? Your access is saved for a future one.

— Im-Fran`,
  })
}

export async function alert(env: Env, subject: string, text: string) {
  console.error(`${subject}: ${text}`)
  try {
    await env.EMAIL.send({ from: env.MAIL_FROM, to: env.NOTIFY_EMAIL, subject, text })
  } catch (error) {
    console.error('could not notify the owner', error)
  }
}

export const notifyOwner = (env: Env, orderId: string, reason: string) =>
  alert(env, `Coffee order ${orderId} needs attention`, reason)
