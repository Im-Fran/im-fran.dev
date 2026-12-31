import type { ReactNode } from 'react'
import { DevBadge } from './DevBadge'

export const CONTACT = 'https://voxel.shop/user/6851'

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="legal">
      <DevBadge />
      <nav aria-label="Legal">
        <a href="/">Home</a>
        <a href="/terms">Terms of Service</a>
        <a href="/privacy">Privacy Policy</a>
      </nav>
      <h1>{title}</h1>
      <p>Last updated: December 31, 2026.</p>
      {children}
    </main>
  )
}
