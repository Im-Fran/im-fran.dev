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
