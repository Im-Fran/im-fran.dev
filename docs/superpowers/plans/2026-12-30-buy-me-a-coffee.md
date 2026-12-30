# Buy Me a Coffee Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Sell coffees through PayPal, with a message wall, thank-you email and single-use voxel.shop coupons.

**Architecture:** The Vike site stays fully pre-rendered. One plain Cloudflare Worker serves `dist/client` as static assets and answers `/api/*`, storing donations in D1. No server adapter for Vike (no `vike-photon`): pages only need `fetch`.

**Tech Stack:** Vike, React, TypeScript, Cloudflare Workers, D1, Email Service, PayPal Orders v2, `node:test` with `node:sqlite`. Only new dependency: `wrangler` (dev).

**Spec:** `docs/superpowers/specs/2026-12-30-buy-me-a-coffee-design.md`

## Global Constraints

- Amount US$3–500, at most 2 decimals, `USD` only. Name ≤40, message ≤280.
- US$5–19.99 → 40 % coupon; US$20+ → 80 %; one coupon, `max_uses: 1`, one chosen plugin.
- UI and email copy in English. Wall never shows amounts or emails; no name → `Anonymous`.
- Secrets `PAYPAL_CLIENT_ID`, `PAYPAL_SECRET`, `VOXEL_API_KEY` only in Worker secrets / `.dev.vars` (git-ignored).
- No git repository yet: no commit steps.

## Review Focus

- `/thanks` reloaded or opened twice at once → one capture, one coupon code, one email.
- PayPal returns `PENDING`, a different amount or a different currency → no reward, nothing on the wall.
- Unknown or foreign `token` on `/thanks` → 404 message, no PayPal call.
- voxel.shop or email down after payment → row stays `paid`, reload retries only what is missing, owner notified.
- Amount at the edges (2.99, 3, 4.99, 5, 19.99, 20, 500, 500.01, `"5,50"`, `NaN`, numbers as strings) → exact tier or rejection.

---

### Task 1: Rules

**Files:** Create `shared/coffee.ts`, `shared/plugins.ts`, `shared/coffee.test.ts`. Delete `components/amount.ts`, `components/amount.test.ts`.

**Interfaces (Produces):**
- `parseCents(raw: string): number | null` (accepts comma decimals; 300–50000)
- `couponPercent(cents: number): 0 | 40 | 80`
- `type Order = { cents: number; name: string; message: string; resourceId: number | null }`
- `parseOrder(body: unknown, plugins: Plugin[]): Order | { error: string }` — body `{ amount: string, name?: string, message?: string, resourceId?: number }`; trims text; requires a listed `resourceId` when percent > 0 and drops it otherwise.
- `type Plugin = { resourceId: number; name: string }`, `PLUGINS: Plugin[]`

- [ ] Write tests: `parseCents` on every edge value of Review Focus; `couponPercent(499)=0, (500)=40, (1999)=40, (2000)=80`; `parseOrder` rejects 41-char name, 281-char message, `$5` without plugin, unlisted plugin, non-object body.
- [ ] `pnpm test` → FAIL; implement; `pnpm test` → PASS.
- [ ] `PLUGINS` starts with one clearly fake entry `{ resourceId: 0, name: 'Example plugin' }` and a comment: replace with the real list before deploying.

### Task 2: Worker, D1 and integrations

**Files:** Create `worker/index.ts`, `worker/paypal.ts`, `worker/voxel.ts`, `worker/email.ts`, `worker/index.test.ts`, `migrations/0001_donations.sql`, `wrangler.jsonc`, `.dev.vars.example`. Modify `package.json`, `tsconfig.json`, `.gitignore` (`.dev.vars`, `.wrangler/`).

**Interfaces:**
- Consumes: Task 1.
- Produces: `handle(request: Request, env: Env, fetcher = fetch): Promise<Response>`, default export `{ fetch }`.
  - `POST /api/coffee` → `{ url }` (PayPal approval link); 400 `{ error }`.
  - `POST /api/coffee/capture` `{ token }` → `{ status: 'paid' | 'pending' | 'failed', percent, coupon: string | null, plugin: string | null, emailed: boolean }`; 404 `{ error }`.
  - `GET /api/wall` → `{ name, message, createdAt }[]`, newest first, max 50.
- `Env`: `DB: D1Database`, `EMAIL: SendEmail`, the three secrets, `PAYPAL_ENV: 'sandbox' | 'live'`, `MAIL_FROM`, `NOTIFY_EMAIL`.
- `createOrder(env, fetcher, cents, origin): Promise<{ id: string; url: string }>` and `captureOrder(env, fetcher, id): Promise<{ status: 'paid' | 'pending' | 'failed'; cents: number; currency: string; email: string }>`. `return_url` `${origin}/thanks`, `cancel_url` `${origin}/`, `user_action: PAY_NOW`, `shipping_preference: NO_SHIPPING`. `ORDER_ALREADY_CAPTURED` → GET the order and map it the same way.
- `addCoupon(env, fetcher, resourceId, code, percent): Promise<void>` — form POST `https://api.voxel.shop/v1/addCouponCode/` with `api_key, resource_id, coupon, percent, max_uses=1`; throws unless `response.success` is true / `"true"`.
- `sendThanks(env, to, coupon)`, `notifyOwner(env, orderId, reason)`.

Table `donations`: `order_id TEXT PRIMARY KEY, status TEXT, amount_cents INTEGER, name TEXT, message TEXT, resource_id INTEGER, coupon_code TEXT UNIQUE, coupon_created_at TEXT, email TEXT, hidden INTEGER DEFAULT 0, email_sent_at TEXT, created_at TEXT`.

Rules: code is `COFFEE-` + 10 random uppercase alphanumerics (`crypto.getRandomValues`), generated at insert. `coupon` in the response is non-null only once `coupon_created_at` is set. Email is claimed with `UPDATE ... SET email_sent_at=? WHERE order_id=? AND email_sent_at IS NULL` before sending, cleared if the send throws.

- [ ] Write tests with a D1 shim over `node:sqlite` (`prepare().bind().first()/all()/run()`, loading the migration), a fake `fetcher` and a fake `EMAIL`: happy path $5; capture twice sequentially and with `Promise.all` → one email, same code; `PENDING`; amount mismatch; currency mismatch; unknown token → 404 and zero fetch calls; voxel failure then retry; email failure then retry; wall excludes `created`, hidden rows and never returns `email`/`amount_cents`.
- [ ] `pnpm test` → FAIL; implement; `pnpm test` → PASS. `pnpm typecheck` → clean.
- [ ] `wrangler.jsonc`: `main: worker/index.ts`, `assets.directory: dist/client`, D1 binding `DB` (`migrations_dir: migrations`), `send_email` binding `EMAIL`. Run `pnpm wrangler d1 migrations apply DB --local` → applied.

### Task 3: Interface

**Files:** Create `components/CoffeeDialog.tsx` (replaces `components/PayPalLink.tsx`), `components/Wall.tsx`, `pages/thanks/+Page.tsx`. Modify `pages/index/+Page.tsx`, `pages/style.css`, `vite.config.ts` (proxy `/api` → `http://localhost:8787`).

**Interfaces:** Consumes Task 1 and the Task 2 endpoints.

- [ ] Dialog: presets 3, 5 (default), 10, 20 and custom; name, message, plugin `<select>` only when `couponPercent > 0`; notice “Your name and message will be public. Your email will not.”; button “Pay with PayPal” disabled while invalid or sending; server `error` shown in the `role="alert"` line. Keep backdrop close and labels.
- [ ] `/thanks`: read `?token`, call capture once; states loading, paid (coupon with plugin name, or thanks only), coupon delayed, pending, failed/unknown, network error with retry. `aria-live="polite"`.
- [ ] Wall under the links: fetch on mount, render as text only; hidden when empty or on error.
- [ ] `pnpm typecheck && pnpm build` → pre-renders `/` and `/thanks`.

### Task 4: Docs and end-to-end

**Files:** Modify `README.md`, `.github/SECURITY.md`, `.github/CONTRIBUTING.md`, `package.json` (`dev:api`, `deploy` scripts), `.claude/launch.json`.

- [ ] README: local setup, `.dev.vars`, migrations, moderation (`wrangler d1 execute DB --remote --command "UPDATE donations SET hidden=1 WHERE order_id='…'"`), deploy, Workers Paid. Remove “static site” claims.
- [ ] Run `pnpm build`, `wrangler dev` with placeholder secrets: check form, wall (seeded row) and `/thanks` with a bad token in the browser, desktop and mobile.
- [ ] With the owner's sandbox credentials in `.dev.vars`: one real sandbox payment. voxel.shop has no sandbox: ask before creating a real test coupon.
