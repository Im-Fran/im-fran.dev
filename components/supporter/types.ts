export type SignedIn = {
  user: { id: string; name: string }
  status: 'none' | 'pending' | 'suspended' | 'active' | 'cancelled' | 'gift'
  until: string | null
  roleOk: boolean
  member: boolean
  available: number
  unlocked: number[]
  pending: number[]
  owned: number[]
  account: { displayName: string; email: string; voxelUsername: string | null }
}

export type Action = 'subscribe' | 'cancel' | 'logout' | 'recheck' | 'account' | 'voxel' | 'unlock'

export type Act = (name: Action, body?: Record<string, unknown>) => void

export const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { dateStyle: 'long' })

export const BENEFITS = ['One Super plugin, yours forever, for every month you pay', 'Priority support while subscribed', 'The Supporter role and its private Discord channels']
