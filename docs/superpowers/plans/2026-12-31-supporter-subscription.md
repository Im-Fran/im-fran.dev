# Supporter subscription Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Discord sign-in and a US$8.99/month PayPal subscription that grants the Supporter role while it is paid, and welcomes the person once.

**Architecture:** The existing Worker and D1. One function, `sync(id)`, reads the subscription from PayPal and makes the row and the Discord role match it; the return from PayPal, the webhook, the cancel button, the page and an hourly cron all call it.

**Tech Stack:** Cloudflare Worker, D1, Vike + React, react-aria-components, PayPal Subscriptions v1, Discord REST v10 and OAuth2, `node:test`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-31-supporter-subscription-design.md`

## Global Constraints

- Price: US$8.99 per month, `USD`, no trial, `payment_failure_threshold: 1`.
- OAuth scopes: `identify guilds.join`. No email is requested or stored.
- Welcome text: `Welcome <@{id}>, our newest Supporter! ☕`, with `allowed_mentions: { users: [id] }`.
- Development uses a test role and a test channel, never the real ones.
- Site and email copy in English. Docs keep their current language.
- Tests run with `pnpm test` (`node --test`), with PayPal and Discord faked. `pnpm typecheck` passes after every task.
- Commits: Conventional Commits, in English, on `im-fran/feat/supporter-subscription`. No push without asking.
- Commits with `.ts`, `.tsx` or `.css` staged need an apple-hig review first (run `--pass` in its own command).

## Decisions of this plan

- If any of the nine settings is missing, the supporter routes answer `503` with `Supporter subscriptions are not available yet.` and the cron does nothing. Coffee deploys are never blocked by it, so the deploy secret check does not change.
- `alerted_at` limits owner emails to one per subscription per day (the cron is hourly).

## Review Focus

1. A forged or edited webhook, or a session cookie: nothing changes, `400`/`401` (Tasks 2, 4).
2. The same event twice, or two requests at once: one welcome, one role call that is harmless to repeat (Task 3).
3. Discord refuses the role: subscription kept, owner told once, cron retries, page says so (Task 3).
4. Refund: a later `sync` must not give the role back (Task 3).
5. A second subscription for the same account: the newer one is cancelled and the owner told (Task 3).

---

### Task 1: Rules and table

**Files:** Create `shared/supporter.ts`, `shared/supporter.test.ts`, `migrations/0002_subscriptions.sql`.

**Interfaces — Produces:**
- `paidUntil(lastPaymentIso: string | null | undefined): string | null` — one calendar month later, clamped to the month's last day.
- `entitles(row: { status: string; paid_until: string | null; revoked_at: string | null }, now: Date): boolean`
- `PRICE_LABEL = 'US$8.99/month'`
- Table `subscriptions(id TEXT PK, discord_id TEXT NOT NULL, status TEXT NOT NULL, paid_until TEXT, has_role INTEGER NOT NULL DEFAULT 0, revoked_at TEXT, welcomed_at TEXT, alerted_at TEXT, checked_at TEXT NOT NULL, created_at TEXT NOT NULL)`, indexes on `discord_id` and `checked_at`.

- [ ] **Step 1: Failing tests**

```ts
assert.equal(paidUntil('2027-01-31T10:00:00Z'), '2027-02-28T10:00:00.000Z')
assert.equal(paidUntil('2026-12-15T00:00:00Z'), '2027-01-15T00:00:00.000Z')
assert.equal(paidUntil(undefined), null)
// now = 2027-01-10
const row = (status, paid_until = null, revoked_at = null) => ({ status, paid_until, revoked_at })
assert.equal(entitles(row('ACTIVE'), now), true)
assert.equal(entitles(row('CANCELLED', '2027-01-20'), now), true)
assert.equal(entitles(row('CANCELLED', '2027-01-01'), now), false)
assert.equal(entitles(row('SUSPENDED', '2027-01-01'), now), false)
assert.equal(entitles(row('APPROVAL_PENDING'), now), false)
assert.equal(entitles(row('ACTIVE', '2027-02-01', '2027-01-05'), now), false)
```

- [ ] **Step 2:** `pnpm test` → FAIL, module not found.
- [ ] **Step 3:** Implement the two functions and the migration.
- [ ] **Step 4:** `pnpm test && pnpm typecheck` → PASS.
- [ ] **Step 5:** Commit `feat(supporter): add entitlement rules and subscriptions table`.

### Task 2: Session and Discord client

**Files:** Create `worker/session.ts`, `worker/session.test.ts`, `worker/discord.ts`. Modify `worker/env.ts`.

**Interfaces — Produces:**
- `Env` gains optional `DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_BOT_TOKEN, DISCORD_GUILD_ID, DISCORD_SUPPORTER_ROLE_ID, DISCORD_SUPPORTER_CHANNEL_ID, PAYPAL_PLAN_ID, PAYPAL_WEBHOOK_ID, SESSION_SECRET`.
- `type User = { id: string; name: string }`
- `signSession(user: User, secret: string, now: Date): Promise<string>` / `readSession(cookieHeader: string | null, secret: string, now: Date): Promise<User | null>` — `base64url(JSON {id,name,exp}).base64url(HMAC-SHA256)`, cookie `session`, 30 days, verified with `crypto.subtle.verify`.
- `authorizeUrl(env, redirectUri, state): string`
- `exchangeCode(env, fetcher, code, redirectUri): Promise<{ user: User; accessToken: string }>` — `name` is `global_name ?? username`.
- `joinGuild(env, fetcher, userId, accessToken): Promise<void>` — `201` and `204` are success.
- `setRole(env, fetcher, userId, on: boolean): Promise<void>` — `PUT`/`DELETE`; on `DELETE`, `404` is success.
- `sendWelcome(env, fetcher, userId): Promise<void>`

Every bot request sends `Authorization: Bot <token>` and `User-Agent: DiscordBot (https://im-fran.dev, 1.0)`, to `https://discord.com/api/v10`. Errors throw with the status and Discord's `code`, never the token.

- [ ] **Step 1: Failing tests** (`session.test.ts`): a signed value reads back `{ id: '42', name: 'fran' }` from `'a=1; session=…'`; returns `null` for another secret, an edited payload, `now` 31 days later, `null` header and `session=garbage`.
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Implement both modules. The Discord client is exercised through the routes in Tasks 3 and 4.
- [ ] **Step 4:** `pnpm test && pnpm typecheck` → PASS.
- [ ] **Step 5:** Commit `feat(supporter): add signed session and Discord client`.

### Task 3: `sync` and the cron

**Files:** Create `worker/subscriptions.ts`, `worker/supporter.ts`, `worker/supporter.test.ts`. Modify `worker/paypal.ts` (export `api` and `reason`), `worker/email.ts`.

**Interfaces — Consumes:** Task 1 and Task 2.

**Produces:**
- `alert(env, subject: string, text: string): Promise<void>` in `email.ts`; `notifyOwner` calls it with its current subject.
- `subscriptions.ts`: `createSubscription(env, fetcher, discordId, origin): Promise<{ id: string; url: string }>` (`custom_id` = Discord ID, `user_action: 'SUBSCRIBE_NOW'`, `shipping_preference: 'NO_SHIPPING'`, return and cancel URL `${origin}/supporter`, link rel `approve`), `getSubscription(env, fetcher, id): Promise<{ status, custom_id, plan_id, billing_info? } | null>` (`null` on `404`), `cancelSubscription(env, fetcher, id): Promise<void>` (`204` success; `422` means already over, also success).
- `supporter.ts`: `configured(env): boolean`; `sync(env, fetcher, id, now = new Date()): Promise<Row | null>`; `revoke(env, fetcher, id, now?): Promise<void>`; `reconcile(env, fetcher = fetch, now = new Date()): Promise<void>`.

`sync`, in order:
1. Read from PayPal. Return `null` if missing, if `plan_id` is not `PAYPAL_PLAN_ID`, or if `custom_id` is not 17–20 digits.
2. Upsert the row (`status`, `paid_until` from `billing_info.last_payment.time`, keeping the old value when absent, `checked_at`).
3. If it is `ACTIVE` and an older row of the same person is `ACTIVE`, cancel this one and `alert`.
4. `wanted` = any row of the person `entitles`. If `wanted`, `setRole(true)`; else if any row has `has_role`, `setRole(false)`. Then store `has_role` on the person's rows. A Discord error leaves `has_role` as it was and alerts at most once per day.
5. If `wanted`, claim the welcome with one `UPDATE … WHERE NOT EXISTS (… welcomed_at IS NOT NULL)`, send, and clear `welcomed_at` if sending fails.

`reconcile`: does nothing unless `configured`. Picks at most 10 rows: `has_role = 1 AND paid_until <= now` first, then `checked_at` older than 24 h, oldest first. Skips `APPROVAL_PENDING` older than 3 days and `CANCELLED`/`EXPIRED` without role. One failing row does not stop the rest.

- [ ] **Step 1: Failing tests** with a fake `fetcher` (PayPal subscriptions in a `Map`, Discord calls recorded) and `node:sqlite` loaded with `0002`:
  - `active subscription gets the role and one welcome` — two `sync` calls: welcome sent once.
  - `two syncs at once welcome once` — `Promise.all`.
  - `cancelled keeps the role until paid_until, then reconcile removes it`
  - `a failed Discord call keeps the subscription, alerts once, and the next run grants the role`
  - `a failed welcome is sent on the next sync`
  - `revoke removes the role and a later sync does not restore it`
  - `a second active subscription is cancelled and the owner alerted`
  - `another plan or a bad custom_id is ignored`
  - `resubscribing does not welcome again`
  - `reconcile takes at most 10 and survives one failure`
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `pnpm test && pnpm typecheck` → PASS.
- [ ] **Step 5:** Commit `feat(supporter): sync subscriptions with the Discord role`.

### Task 4: Routes, webhook and cron trigger

**Files:** Modify `worker/supporter.ts`, `worker/index.ts`, `worker/supporter.test.ts`, `wrangler.jsonc`, `.dev.vars.example`.

**Interfaces — Produces:** `route(request, env, fetcher): Promise<Response | null>` in `supporter.ts`, called from `handle`. `GET /api/supporter` returns:

```ts
{ user: null }
| { user: User; status: 'none' | 'active' | 'cancelled'; until: string | null; roleOk: boolean }
```

`active` is an `ACTIVE` row that entitles; `cancelled` is any other row that entitles; `until` is its `paid_until`; `roleOk` is false when the person is entitled and `has_role` is 0.

| Route | Behaviour |
|---|---|
| `GET /api/auth/discord` | `302` to Discord; cookie `state`, 10 min |
| `GET /api/auth/callback` | state must match the cookie, else `302 /supporter?error=signin`; join the server (a failure is logged, not fatal); set `session`; `302 /supporter` |
| `POST /api/auth/logout` | clear `session` |
| `GET /api/supporter` | if `?subscription_id=` belongs to this person, or their rows were checked over a minute ago, `sync` them |
| `POST /api/supporter/subscribe` | `409` if entitled or `ACTIVE`; cancel a `SUSPENDED` one; create, insert the row, return `{ url }` |
| `POST /api/supporter/cancel` | cancel their `ACTIVE` one, `sync`, return the state; `404` if none |
| `POST /api/paypal/webhook` | verify, then act |

- Cookies: `HttpOnly; Secure; SameSite=Lax; Path=/`. `redirect_uri` is `${SITE_URL || origin}/api/auth/callback`.
- `POST` with a session requires `Origin` equal to the site origin, else `403`. No session: `401`.
- Webhook: call `/v1/notifications/verify-webhook-signature` with the five `paypal-*` headers, `webhook_id`, and `webhook_event` inserted as the **raw body text** (re-serialising can break the signature). Not `SUCCESS` → `400`.
- Subscription ID: `resource.id` for `BILLING.SUBSCRIPTION.*`; `resource.billing_agreement_id` for `PAYMENT.SALE.COMPLETED` and `REVERSED`; for `REFUNDED`, `GET /v1/payments/sale/{resource.sale_id}` and take its `billing_agreement_id`. `REFUNDED`/`REVERSED` call `revoke`; the rest call `sync`. No ID → `200`. An error → `502`, so PayPal retries.
- `worker/index.ts` adds `scheduled: (_event, env) => reconcile(env)`. `wrangler.jsonc` adds `"triggers": { "crons": ["0 * * * *"] }` to `development` and `production`, and in each a commented list of the six variables still to fill in.

- [ ] **Step 1: Failing tests:**
  - `not configured answers 503 and coffee still works`
  - `sign-in round trip sets a session and joins the server` — redirect has `scope=identify+guilds.join`.
  - `callback with a wrong or missing state sets no session`
  - `subscribe requires a session and the same origin` — `401`, `403`.
  - `subscribe returns the PayPal link with custom_id`; `subscribe while active is 409`
  - `returning from PayPal grants the role`
  - `someone else's subscription_id is not synced`
  - `cancel keeps access until the paid date`
  - `webhook with a bad signature changes nothing` (`400`)
  - `repeated activation webhook welcomes once`; `refund webhook removes the role`
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `pnpm test && pnpm typecheck` → PASS; `pnpm build && pnpm wrangler deploy --env development --dry-run` → no errors.
- [ ] **Step 5:** Commit `feat(supporter): add Discord sign-in, subscription routes and webhook`.

### Task 5: Page, legal texts, setup script and docs

**Files:** Create `pages/supporter/+Page.tsx`, `pages/supporter/+config.ts`, `scripts/paypal-setup.mjs`. Modify `pages/index/+Page.tsx`, `pages/style.css`, `pages/terms/+Page.tsx`, `pages/privacy/+Page.tsx`, `components/LegalPage.tsx` (date stays current), `docs/DEPLOY.md`, `README.md`, `.github/SECURITY.md`.

**Interfaces — Consumes:** the routes of Task 4 and `PRICE_LABEL`.

- Page states: loading; signed out (`Sign in with Discord` link); `none` (`Subscribe · US$8.99/month`, `Sign out`); `active` (`Renews on <date>`, `Cancel subscription` with a confirmation dialog, react-aria); `cancelled` (`Access until <date>`); returning with `subscription_id` but not yet active (`Confirming your subscription…`, `Check again`); `roleOk: false` (`Your role is delayed. I have been notified.`); `503`, errors and `?error=signin` shown in an `aria-live` region. Buttons stay focusable while busy (`isPending`, not `disabled`). Under the subscribe button: renews monthly, cancel any time, links to `/terms` and `/privacy`.
- Home: a `Become a Supporter` link next to the coffee card, using the existing card style.
- Terms: a `Supporter subscription` section (monthly auto-renewal at US$8.99, cancel any time, access to the end of the paid period, no refunds except where the law requires, role can be removed for breaking the server rules). Support section: `Discord (coming soon)` stays.
- Privacy: a section for what a subscription stores (Discord ID, PayPal subscription ID, status, dates) and the session cookie (ID and display name, 30 days); add Discord to the services; reword section 5, which says the site sets no own cookies.
- `scripts/paypal-setup.mjs <sandbox|live> <siteUrl>`: reads `PAYPAL_CLIENT_ID`/`PAYPAL_SECRET` from the environment; creates product (`type: 'SERVICE'`), plan and webhook (`<siteUrl>/api/paypal/webhook`, the events of Task 4); prints `PAYPAL_PLAN_ID=` and `PAYPAL_WEBHOOK_ID=`; asks `y/N` before doing it for `live`; exits non-zero with PayPal's error otherwise.
- `docs/DEPLOY.md`: the Discord application (redirect URLs per environment), bot permissions (`Create Instant Invite`, `Manage Roles`, `Send Messages`), role order, the three secrets, the six variables, the script, and `pnpm wrangler d1 migrations apply DB` (already run by the pipeline).

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `pnpm typecheck && pnpm test && pnpm build` → PASS, `/supporter` prerendered.
- [ ] **Step 3:** In the browser at desktop and 375 px, with a local `.dev.vars` and faked states: every page state renders, keyboard reaches every control, no console errors.
- [ ] **Step 4:** apple-hig review, then commit `feat(supporter): add supporter page, legal texts and setup`.

### Task 6: Sandbox check in `dev.im-fran.dev` (needs you)

- [ ] You: create the Discord app and bot, test role and channel; load secrets; run the script; send the six IDs.
- [ ] Add the IDs to `wrangler.jsonc` (`development`), then PR and a `.dev` tag, each with your confirmation.
- [ ] Subscribe with a sandbox buyer (US): role and welcome appear. Cancel: access until the date. Refund from PayPal sandbox: role removed.
- [ ] Confirm the two open points of the spec (which ID `PAYMENT.SALE.*` carries; your account can sell subscriptions) and fix with a test if they differ.
