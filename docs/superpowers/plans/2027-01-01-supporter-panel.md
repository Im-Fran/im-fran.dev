# Supporter Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each confirmed Supporter charge gives one lifetime access to a `Super` plugin, announced by email and redeemed from a three-tab panel at `/supporter`.

**Architecture:** The existing Worker and D1. `sync()` records each charge as a `payments` row (idempotent), and a free row is one access. Redeeming assigns the row a `resource_id` and calls voxel.shop `addBuyer`.

**Tech Stack:** Cloudflare Workers, D1, Vike + React 19, `react-aria-components`, `node:test` with `node:sqlite`.

**Spec:** [docs/superpowers/specs/2027-01-01-supporter-panel-design.md](../specs/2027-01-01-supporter-panel-design.md)

## Global Constraints

- No new dependencies. Site copy and emails in English.
- One access per confirmed charge; unlocked plugins are kept forever, and unused accesses survive cancellation.
- `Super` plugin = an entry of `shared/plugins.ts` whose `name` starts with `Super`.
- `addBuyer` and `getResourceUserData` run only if `env.PAYPAL_ENV === 'live' || env.SANDBOX_COUPONS === 'true'`.
- No pause and no voluntary suspension.
- Errors and logs never include the voxel.shop API key.
- Every new table or column is classified in `scripts/refresh-dev-data.mjs` (its test fails otherwise).
- Branch `im-fran/feat/supporter-panel`, PR into `dev`. Conventional Commits in English.

## Review Focus

- The webhook, a page visit and the cron see the same charge at once: one row, one email (Task 2).
- Double click or two tabs on Unlock: one access spent at most (Task 4).
- PayPal sends no subscriber email: the access is recorded and the email goes out once an address is saved (Task 2).
- Unknown or misspelt Voxel username: a clear error, nothing saved (Task 3).
- `addBuyer` fails or its answer is lost: the access is not lost, and a retry does not spend one on a plugin already owned (Task 4).

---

### Task 1: Check `addBuyer` with a real call (manual, blocks release; do it first)

**Files:** none.

- [ ] **Step 1: The owner runs the call** with a test Voxel account (never give the key to the agent):

```bash
curl -s "https://api.voxel.shop/v1/getUserId?username=TEST_USERNAME"
```

```bash
read -s KEY && curl -s -X POST https://api.voxel.shop/v1/addBuyer --data-urlencode "api_key=$KEY" -d resource_id=1478 -d user_id=TEST_ID
```

- [ ] **Step 1b: Record the answers nobody has documented** (status and body), and match `worker/voxel.ts` and the test fakes to them. Run the first two before `addBuyer` and the third after it:

```bash
curl -si "https://api.voxel.shop/v1/getUserId?username=no-such-user-zzz"
```

```bash
read -s KEY && curl -si -X POST https://api.voxel.shop/v1/getResourceUserData --data-urlencode "api_key=$KEY" -d resource_id=1478 -d user_id=TEST_ID
```

The same `getResourceUserData` call again once the buyer is added. The code expects `success: true` with `resource.purchaseValid` for both an owner and a non-owner, and a 200 with `success: false` for an unknown name.

- [ ] **Step 2: Confirm** the test account can download SuperAuth without paying, and note whether a sale or charge shows in the seller dashboard.

Expected: `"success": true`, download available, no charge. Anything else: stop and revisit the spec.

---

### Task 2: Record charges and email the access

**Files:**
- Create: `migrations/0003_panel.sql`, `worker/access.ts`
- Modify: `worker/supporter.ts` (`sync`, `revoke`, `reconcile`), `worker/subscriptions.ts` (`Subscription` type), `worker/email.ts`, `scripts/refresh-dev-data.mjs` (rules)
- Test: `worker/supporter.test.ts` (`setup()` also loads `0003_panel.sql`; `add()` takes an optional subscriber email, default `fran@example.com`, `null` for none)

**Interfaces:**
- Produces:
  - `accessOf(env, discordId: string): Promise<{ member: boolean; available: number; unlocked: number[] }>` in `worker/access.ts`. `member` = has any row; `available` = rows with `resource_id` and `voided_at` null.
  - `sendPending(env, discordId?: string): Promise<void>` in `worker/access.ts`.
  - `sendAccess(env, to: string, available: number): Promise<void>` in `worker/email.ts`.
  - `Subscription.subscriber?: { email_address?: string }`.

Migration:

```sql
CREATE TABLE accounts (
  discord_id TEXT PRIMARY KEY,
  display_name TEXT,
  email TEXT,
  voxel_user_id INTEGER,
  voxel_username TEXT
);

CREATE TABLE payments (
  subscription_id TEXT NOT NULL,
  paid_at TEXT NOT NULL,
  discord_id TEXT NOT NULL,
  resource_id INTEGER,
  unlocked_at TEXT,
  voided_at TEXT,
  emailed_at TEXT,
  PRIMARY KEY (subscription_id, paid_at),
  UNIQUE (discord_id, resource_id)
);
```

- [ ] **Step 1: Write the failing tests**

```ts
const payments = (s: ReturnType<typeof setup>) => s.sqlite.prepare('SELECT * FROM payments ORDER BY paid_at').all() as any[]

test('each charge gives one access and one email, however often it is seen', async () => {
  const s = setup()
  s.add('I-1')
  await Promise.all([sync(s.env, s.fetcher, 'I-1', NOW), sync(s.env, s.fetcher, 'I-1', NOW)])
  assert.equal(payments(s).length, 1)
  assert.deepEqual(s.state.mails.map((m) => m.to), ['fran@example.com'])
  assert.match(s.state.mails[0].text, /\/supporter#access/)
  s.add('I-1', 'ACTIVE', '2027-02-05T00:00:00Z')
  await sync(s.env, s.fetcher, 'I-1', at('2027-02-06T00:00:00Z'))
  assert.equal((await accessOf(s.env, FRAN)).available, 2)
  assert.equal(s.state.mails.length, 2)
})

test('without an email the access is kept and the email waits for an address', async () => {
  const s = setup()
  s.add('I-1', 'ACTIVE', '2027-01-05T00:00:00Z', FRAN, null)
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(s.state.mails.length, 0)
  s.sqlite.prepare('INSERT INTO accounts (discord_id, email) VALUES (?, ?)').run(FRAN, 'new@example.com')
  await reconcile(s.env, s.fetcher, NOW)
  await reconcile(s.env, s.fetcher, NOW)
  assert.deepEqual(s.state.mails.map((m) => m.to), ['new@example.com'])
})

test('a failed email is retried by the cron', async () => {
  const s = setup()
  s.add('I-1')
  const send = s.env.EMAIL.send
  s.env.EMAIL.send = async () => {
    throw new Error('down')
  }
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal(payments(s)[0].emailed_at, null)
  s.env.EMAIL.send = send
  await reconcile(s.env, s.fetcher, NOW)
  assert.equal(s.state.mails.length, 1)
})

test('a refund voids the unused access of the latest charge only', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  s.add('I-1', 'ACTIVE', '2027-02-05T00:00:00Z')
  await sync(s.env, s.fetcher, 'I-1', at('2027-02-06T00:00:00Z'))
  await revoke(s.env, s.fetcher, 'I-1', at('2027-02-07T00:00:00Z'))
  assert.deepEqual(payments(s).map((p) => Boolean(p.voided_at)), [false, true])
  assert.equal((await accessOf(s.env, FRAN)).available, 1)
})
```

- [ ] **Step 2: Run** `pnpm test` — FAIL (`payments` missing / `accessOf` not defined).

- [ ] **Step 3: Implement.**
  - In `sync()`, after the subscription upsert: save the PayPal email (`INSERT INTO accounts … ON CONFLICT (discord_id) DO UPDATE SET email = COALESCE(accounts.email, excluded.email)`), `INSERT OR IGNORE` the charge when `billing_info.last_payment.time` exists, with `voided_at = row.revoked_at`, then `sendPending(env, row.discord_id)`.
  - `sendPending`: for each row with `emailed_at` and `voided_at` null whose account has an email (`LIMIT 10`): claim with `UPDATE … SET emailed_at = ? WHERE … AND emailed_at IS NULL`, send only if `changes`, unset the claim and `console.error` if sending throws (never rethrow).
  - `revoke()`: inside the first-mark branch, set `voided_at` on that subscription's `MAX(paid_at)` row if `resource_id IS NULL`.
  - `reconcile()`: call `sendPending(env)` at the end.
  - `sendAccess`: subject `You have a plugin to unlock`; text says how many accesses are available and links `https://im-fran.dev/supporter#access` (`env.SITE_URL` if set), and that an access is saved for a future plugin if every current one is already owned.

- [ ] **Step 4: Classify** in `createRules()`. `accounts`: `keep: []`; `discord_id` uses the same function as `subscriptions.discord_id`; `display_name`, `email`, `voxel_user_id`, `voxel_username` are faked (`null` stays `null`, the id stays a number). `payments`: `keep: ['paid_at', 'resource_id', 'unlocked_at', 'voided_at', 'emailed_at']`; `subscription_id` and `discord_id` use the same functions as in `subscriptions`, so rows still match.

- [ ] **Step 5: Run** `pnpm test && pnpm typecheck` — PASS.

- [ ] **Step 6: Commit** `feat(supporter): record each charge as a plugin access and email it`

---

### Task 3: Account details and Voxel link

**Files:**
- Create: `worker/account.ts`
- Modify: `worker/voxel.ts`, `worker/supporter.ts` (`view`, `route`)
- Test: `worker/supporter.test.ts` (fake fetcher answers `https://api.voxel.shop/v1/getUserId`: username `fran` → `{ response: { success: true, user: { id: 42, username: 'Fran' } } }`, else `{ response: { success: false } }`)

**Interfaces:**
- Consumes: `accessOf` (Task 2).
- Produces:
  - `getUserId(fetcher, username: string): Promise<{ id: number; username: string } | null>` in `worker/voxel.ts` (GET with `?username=`).
  - `accountOf(env, discordId): Promise<{ displayName: string | null; email: string | null; voxelUsername: string | null; voxelUserId: number | null }>`, `saveAccount(request, env, user)` and `linkVoxel(request, env, fetcher, user)` returning `{ error: string; status: number } | null`, all in `worker/account.ts`.
  - `GET /api/supporter` (and every response built by `view()`) adds `member: boolean`, `available: number`, `unlocked: number[]`, `account: { displayName: string; email: string; voxelUsername: string | null }` (`displayName` falls back to the Discord name).
  - `POST /api/supporter/account` body `{ displayName, email }`; `POST /api/supporter/voxel` body `{ username }`. Both answer with `view()`.

- [ ] **Step 1: Write the failing tests**

```ts
const post = (s: ReturnType<typeof setup>, path: string, body: unknown) =>
  s.call('POST', `/api/supporter/${path}`, { who: FRAN, body: JSON.stringify(body) })

test('account details are validated and saved', async () => {
  const s = setup()
  for (const bad of [{ displayName: '', email: 'a@b.co' }, { displayName: 'x'.repeat(41), email: 'a@b.co' }, { displayName: 'Fran', email: 'nope' }, null]) {
    assert.equal((await post(s, 'account', bad)).status, 400)
  }
  const { data } = await post(s, 'account', { displayName: ' Fran ', email: 'a@b.co' })
  assert.deepEqual(data.account, { displayName: 'Fran', email: 'a@b.co', voxelUsername: null })
})

test('linking voxel stores the resolved user, and an unknown username saves nothing', async () => {
  const s = setup()
  assert.equal((await post(s, 'voxel', { username: 'nobody' })).status, 404)
  const { data } = await post(s, 'voxel', { username: 'fran' })
  assert.equal(data.account.voxelUsername, 'Fran')
})

test('account routes need a session and the same origin', async () => {
  const s = setup()
  assert.equal((await s.call('POST', '/api/supporter/account')).status, 401)
  assert.equal((await s.call('POST', '/api/supporter/voxel', { who: FRAN, origin: 'https://evil.test' })).status, 403)
})
```

- [ ] **Step 2: Run** `pnpm test` — FAIL with 404 `Not found.`

- [ ] **Step 3: Implement.** Limits: `displayName` trimmed, 1–40; `email` ≤254 and `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`; `username` trimmed, 1–50. Unknown username: 404 `We could not find that voxel.shop username.` Upsert with `ON CONFLICT (discord_id)`. `saveAccount` calls `sendPending(env, user.id)` after saving.

- [ ] **Step 4: Run** `pnpm test && pnpm typecheck` — PASS.

- [ ] **Step 5: Commit** `feat(supporter): let subscribers edit their account and link voxel.shop`

---

### Task 4: Unlock a plugin

**Files:**
- Modify: `shared/plugins.ts`, `worker/voxel.ts`, `worker/access.ts`, `worker/supporter.ts` (`route`)
- Test: `worker/supporter.test.ts` (fake `getResourceUserData` → `{ response: { success: true, resource: { purchaseValid: state.owned } } }`; fake `addBuyer` records `resource_id` in `state.granted`, or answers `success: false` when `state.voxelDown`)

**Interfaces:**
- Consumes: `accountOf`, the `post` test helper (Task 3), `accessOf` (Task 2).
- Produces:
  - `Plugin = { resourceId: number; name: string; tagline: string; icon: string }`; `SUPER_PLUGINS: Plugin[] = PLUGINS.filter((p) => p.name.startsWith('Super'))`. Taglines: SuperAuth `Secure your users and server!`, SuperManager `Fully customize your server.`; icons `https://r2-product-icon.voxel.shop/default/<resourceId>?t=1`.
  - `ownsResource(env, fetcher, resourceId, userId: number): Promise<boolean>` and `addBuyer(env, fetcher, resourceId, userId: number): Promise<void>` in `worker/voxel.ts` (POST like `addCoupon`, throw unless `success` is `true`).
  - `unlock(env, fetcher, discordId: string, resourceId: unknown, now: Date): Promise<{ error: string; status: number } | null>` in `worker/access.ts`.
  - `POST /api/supporter/unlock` body `{ resourceId: number }`, answers with `view()`.

- [ ] **Step 1: Write the failing tests**

```ts
async function ready() {
  const s = setup()
  s.env.SANDBOX_COUPONS = 'true'
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  await post(s, 'voxel', { username: 'fran' })
  return s
}

test('unlocking spends one access and adds the buyer', async () => {
  const s = await ready()
  const { data } = await post(s, 'unlock', { resourceId: 1478 })
  assert.deepEqual([data.available, data.unlocked, s.state.granted], [0, [1478], ['1478']])
  assert.equal((await post(s, 'unlock', { resourceId: 1645 })).status, 409)
})

test('two unlocks at once spend one access', async () => {
  const s = await ready()
  s.add('I-1', 'ACTIVE', '2027-02-05T00:00:00Z')
  await sync(s.env, s.fetcher, 'I-1', at('2027-02-06T00:00:00Z'))
  await Promise.all([post(s, 'unlock', { resourceId: 1478 }), post(s, 'unlock', { resourceId: 1478 })])
  assert.equal((await accessOf(s.env, FRAN)).available, 1)
  assert.equal(s.state.granted.length, 1)
})

test('a failed addBuyer keeps the access and alerts', async () => {
  const s = await ready()
  s.state.voxelDown = true
  assert.equal((await post(s, 'unlock', { resourceId: 1478 })).status, 502)
  assert.equal((await accessOf(s.env, FRAN)).available, 1)
  assert.equal(s.state.mails.at(-1)!.to, 'owner@example.com')
})

test('a plugin already owned is marked without spending an access', async () => {
  const s = await ready()
  s.state.owned = true
  const { data } = await post(s, 'unlock', { resourceId: 1478 })
  assert.deepEqual([data.available, data.unlocked, s.state.granted], [1, [1478], []])
})

test('only Super plugins, only with voxel linked, and sandbox never adds buyers', async () => {
  const s = setup()
  s.add('I-1')
  await sync(s.env, s.fetcher, 'I-1', NOW)
  assert.equal((await post(s, 'unlock', { resourceId: 1 })).status, 400)
  assert.equal((await post(s, 'unlock', { resourceId: 1478 })).status, 409)
  await post(s, 'voxel', { username: 'fran' })
  assert.equal((await post(s, 'unlock', { resourceId: 1478 })).status, 200)
  assert.deepEqual(s.state.granted, [])
})
```

- [ ] **Step 2: Run** `pnpm test` — FAIL with 404.

- [ ] **Step 3: Implement.** Order: validate plugin (400) → Voxel linked (409 `Link your voxel.shop account first.`) → not already in `unlocked` (409) → if real and `ownsResource`, insert an "owned" row (`subscription_id = 'owned'`, `paid_at = crypto.randomUUID()`, `resource_id`, `unlocked_at`, `emailed_at` set; comment why) → else claim the oldest free row:

```sql
UPDATE payments SET resource_id = ?, unlocked_at = ?
WHERE rowid = (SELECT rowid FROM payments WHERE discord_id = ? AND resource_id IS NULL AND voided_at IS NULL ORDER BY paid_at LIMIT 1)
```

A UNIQUE violation or `changes === 0` is a 409 (`You have no access left to use.` for the latter). Then, if real, `addBuyer`; on error release the row, `alert()` the owner and return 502 `voxel.shop did not answer. Your access was not used.`

- [ ] **Step 4: Run** `pnpm test && pnpm typecheck` — PASS.

- [ ] **Step 5: Commit** `feat(supporter): unlock Super plugins on voxel.shop`

---

### Task 5: The panel

**Files:**
- Create: `components/supporter/Panel.tsx`, `Account.tsx`, `Subscription.tsx`, `Access.tsx` (same folder), `components/supporter/types.ts`
- Modify: `pages/supporter/+Page.tsx`, `pages/style.css`

**Interfaces:**
- Consumes: the `view()` shape (Task 3), the three POST routes (Tasks 3–4), `SUPER_PLUGINS`.
- Produces: `Panel` props `{ state: SignedIn; busy: string; error: string; notice: string; act(name: string, body?: unknown): Promise<void> }`; `SignedIn` lives in `types.ts`.

- [ ] **Step 1: Extend `act`** in `+Page.tsx` to accept `account | voxel | unlock` with a JSON body (`request` takes an optional body), keeping the "latest answer wins" rule. `account` sets notice `Saved.`, `unlock` sets `<plugin> is now on your voxel.shop account.`
- [ ] **Step 2: Render `Panel` when `state.user && state.member`**; otherwise the current page, whose perks and `.note` now mention `One free Super plugin, yours forever, for every month you pay` and `Priority support while subscribed`.
- [ ] **Step 3: Build the panel** with `Tabs`, `TabList`, `Tab`, `TabPanel`. `orientation` follows `matchMedia('(min-width: 700px)')` (vertical left on desktop, horizontal top on mobile). Selected key `account | subscription | access`, read from and written to `location.hash` with `history.replaceState` (keeps the query string).
  - `Account`: Discord name, role status, Re-Check Status, Sign out; form for name and email; form for the voxel username with the hint link `https://voxel.shop/account/settings`.
  - `Subscription`: `PRICE_LABEL`, benefit list, renews/ends date, confirming state with "Check again", Subscribe again when `offer`, and the existing cancel dialog moved here.
  - `Access`: `N access(es) available`, one card per `SUPER_PLUGINS` (icon, name, tagline, `Unlock` / `Unlocked`). Disabled `Unlock` states why (`Link your voxel.shop account` / `No access available`). Confirm dialog: `<plugin> will be added to the voxel.shop account <username>.`
- [ ] **Step 4: Run** `pnpm typecheck && pnpm test && pnpm build` — PASS.
- [ ] **Step 5: Check in the browser** at 1280px and 375px: sign a session with the local `SESSION_SECRET`, seed local D1 (`pnpm wrangler d1 migrations apply DB --local`) with one subscription and one payment, and confirm tabs, keyboard navigation, `#access` deep link, disabled reasons and the non-member page.
- [ ] **Step 6: Commit** `feat(supporter): turn the page into a subscription panel`

---

### Task 6: Legal texts and deploy notes

**Files:** Modify `pages/terms/+Page.tsx` (sections 7, 9), `pages/privacy/+Page.tsx` (sections 3, 4, 5), `docs/DEPLOY.md`

- [ ] **Step 1: Terms.** §9: one access to a `Super` plugin per monthly payment; unlocked plugins are kept after cancelling or a refund; unused accesses survive cancelling; a refund removes the role, priority support and that charge's unused access; no cash value. §7: subscribers get priority support in the Supporter channels, no guaranteed response time.
- [ ] **Step 2: Privacy.** Stored: name on the site, contact email (from PayPal, editable), voxel.shop username and ID, unlocked plugins. voxel.shop receives the user ID; plugin icons load from voxel.shop. Replace "Your email is not requested".
- [ ] **Step 3: DEPLOY.md.** `VOXEL_API_KEY` needs «Add & Edit Buyers»; development only calls `addBuyer` with `SANDBOX_COUPONS=true`.
- [ ] **Step 4: Run** `pnpm build` — PASS. **Commit** `docs: cover plugin accesses in the legal texts and deploy notes`
