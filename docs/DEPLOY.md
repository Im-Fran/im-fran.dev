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
   secrets `CLOUDFLARE_API_TOKEN` (Workers Scripts: Edit, D1: Edit;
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

The databases were created with `wrangler d1 create`; their ids are in `wrangler.jsonc`.

## Roll back

- **Code:** `pnpm wrangler rollback --env production`, or run `Deploy` again with an older tag.
  The environments only accept `v*` tags, so start it from the tag itself:
  `gh workflow run deploy.yml --ref v1.0.0 -f tag=v1.0.0`.
- **Data:** migrations are not reverted. Keep them compatible with the running version: add first,
  use later, remove in a following release.
