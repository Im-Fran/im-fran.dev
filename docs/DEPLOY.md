# Environments and deploys

Merging to `dev` publishes nothing. A tag does.

| Tag | GitHub environment | Worker | D1 database | PayPal | Domain |
| --- | --- | --- | --- | --- | --- |
| `vX.Y.Z.dev` | `development` | `im-fran-dev` | `im-fran-dev` | sandbox | `dev.im-fran.dev` |
| `vX.Y.Z` | `production` | `im-fran` | `im-fran` | live | `im-fran.dev` |

Any other tag fails. The domains are declared in `wrangler.jsonc` (`workers.dev` is off), and the
development site shows a "Development Environment" badge.

## Publish

```sh
pnpm release 1.0.0 --dev --push   # development
pnpm release 1.0.0 --push         # production
```

The script tags the tip of `origin/dev` and asks before pushing. The `Deploy` workflow then
checks the tag, tests, checks secrets, migrates, deploys and verifies `/api/version`.
Release to development first and try it. The pipeline does not enforce that order.

## One-time setup

1. **GitHub environments** `development` and `production`, limited to `v*` tags, each with the
   secrets `CLOUDFLARE_API_TOKEN` (Workers Scripts: Edit, D1: Edit, Workers R2 Storage: Edit;
   add Workers Routes: Edit on the `im-fran.dev` zone to attach or change a domain) and `CLOUDFLARE_ACCOUNT_ID`.
2. **Tag rules:** protect `v*` tags from being moved or deleted.
3. **Email:** onboard `mail.im-fran.dev` as a sending domain in Cloudflare Email Service (the sender is `coffee@mail.im-fran.dev`). Sending to donors needs Workers Paid.
4. **Worker secrets**, per environment (sandbox keys for development, live keys for production):

```sh
export CLOUDFLARE_ACCOUNT_ID=<account id>
pnpm wrangler secret put PAYPAL_CLIENT_ID --env development
pnpm wrangler secret put PAYPAL_SECRET --env development
pnpm wrangler secret put NOTIFY_EMAIL --env development

pnpm wrangler secret put PAYPAL_CLIENT_ID --env production
pnpm wrangler secret put PAYPAL_SECRET --env production
pnpm wrangler secret put NOTIFY_EMAIL --env production
pnpm wrangler secret put VOXEL_API_KEY --env production
```

`VOXEL_API_KEY` needs the «Add & Edit Buyers» permission: Supporters unlock plugins with it
(`addBuyer`). It also needs «List resources & buyers», to see who already has a plugin
(`listBuyers`).

`ADMIN_DISCORD_ID` is the Discord ID of who can use `/admin` to give subscriptions by hand
(cash, gifts). Without it the admin routes answer 404.

```sh
pnpm wrangler secret put ADMIN_DISCORD_ID --env development
pnpm wrangler secret put ADMIN_DISCORD_ID --env production
``` Development only adds real buyers (or coupons) with `SANDBOX_COUPONS=true`.
Before the first production release with plugin accesses, check by hand that a buyer added
through the API gets the plugin without being charged (see
`docs/superpowers/plans/2027-01-01-supporter-panel.md`, Task 1).

The databases were created with `wrangler d1 create`; their ids are in `wrangler.jsonc`.

## CDN

Images and fonts live in `assets/` and are imported from the code, so their names carry a hash. A
deploy builds with `CDN_URL`, uploads them to the environment's bucket and then publishes. JS and CSS
stay on the Worker, and so does everything in a local build.

| Environment | Bucket | Domain |
| --- | --- | --- |
| `development` | `im-fran-cdn-dev` | `cdn-dev.im-fran.dev` |
| `production` | `im-fran-cdn` | `cdn.im-fran.dev` |

Once, **before the first deploy** (the zone id is on the `im-fran.dev` overview page):

```sh
pnpm wrangler r2 bucket create im-fran-cdn-dev
pnpm wrangler r2 bucket domain add im-fran-cdn-dev --domain cdn-dev.im-fran.dev --zone-id <zone id> --min-tls 1.2
echo '{"rules":[{"allowed":{"origins":["https://dev.im-fran.dev"],"methods":["GET","HEAD"]}}]}' > cors.json
pnpm wrangler r2 bucket cors set im-fran-cdn-dev --file cors.json

pnpm wrangler r2 bucket create im-fran-cdn
pnpm wrangler r2 bucket domain add im-fran-cdn --domain cdn.im-fran.dev --zone-id <zone id> --min-tls 1.2
echo '{"rules":[{"allowed":{"origins":["https://im-fran.dev"],"methods":["GET","HEAD"]}}]}' > cors.json
pnpm wrangler r2 bucket cors set im-fran-cdn --file cors.json
rm cors.json
```

Without the CORS rule the browser refuses the fonts.

## Refresh the development data

The `Refresh dev data` workflow replaces the development database (tables, columns and rows) with an
anonymized copy of production, then copies the production CDN into the development one. Everything
in the development database is lost, test subscriptions included. Production is only read, and its
database is blocked while it is exported (seconds at this size).

```sh
gh workflow run refresh-dev-data.yml --ref dev -f confirm=refresh-dev
```

Once: create the GitHub environment `refresh-dev`, limited to the `dev` branch, with the secrets
`CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (D1: Edit, Workers R2 Storage: Edit).

A migration that adds a table or column must also classify it in `scripts/refresh-dev-data.mjs`
(copied or anonymized); `pnpm test` fails until it does. To rehearse against the local databases:
`node scripts/refresh-dev-data.mjs --local`.

## Supporter subscriptions

The feature answers "not available yet" until all nine settings exist. Do these per environment.
**Development uses a test role and a test channel**: its money is fake.

1. **Discord application** (discord.com/developers): under OAuth2 add the redirect
   `https://dev.im-fran.dev/api/auth/callback` (production: `https://im-fran.dev/api/auth/callback`).
2. **Bot:** invite it with Create Instant Invite, Manage Roles, View Channel and Send Messages. Drag its
   role **above** the Supporter role. It must see and write in `#supporters-lounge`.
3. **Channels:** make the private ones visible to the Supporter role.
4. **PayPal plan and webhook**, once per environment:

```sh
PAYPAL_CLIENT_ID=… PAYPAL_SECRET=… node scripts/paypal-setup.mjs sandbox https://dev.im-fran.dev
PAYPAL_CLIENT_ID=… PAYPAL_SECRET=… node scripts/paypal-setup.mjs live https://im-fran.dev
```

5. **Variables** in `wrangler.jsonc`, in that environment's `vars`: `DISCORD_CLIENT_ID`, `DISCORD_GUILD_ID`,
   `DISCORD_SUPPORTER_ROLE_ID`, `DISCORD_SUPPORTER_CHANNEL_ID` (right-click and Copy ID with Developer Mode on),
   `PAYPAL_PLAN_ID`, `PAYPAL_WEBHOOK_ID`.
6. **Secrets:** `pnpm wrangler secret put <NAME> --env <environment>` for `DISCORD_CLIENT_SECRET`,
   `DISCORD_BOT_TOKEN` and `SESSION_SECRET` (any long random string, e.g. `openssl rand -base64 32`).

To remove a supporter who breaks the rules (removing the role in Discord alone is undone by the next review),
cancel the subscription in PayPal and run:

```sh
pnpm wrangler d1 execute DB --env production --remote --command "UPDATE subscriptions SET revoked_at = datetime('now') WHERE id = 'SUBSCRIPTION_ID'"
```

A cron runs every hour as a backup for the webhooks and removes the role when a cancelled period ends.

## Roll back

- **Code:** `pnpm wrangler rollback --env production`, or run `Deploy` again with an older tag.
  The environments only accept `v*` tags, so start it from the tag itself:
  `gh workflow run deploy.yml --ref v1.0.0 -f tag=v1.0.0`.
- **Data:** migrations are not reverted. Keep them compatible with the running version: add first,
  use later, remove in a following release.
