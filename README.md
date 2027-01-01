<div align="center">

# ☕ im-fran.dev

**Personal landing page of [Im-Fran](https://github.com/Im-Fran), with a "buy me a coffee" button, a message wall and plugin discounts.**

[![CI](https://img.shields.io/github/actions/workflow/status/Im-Fran/im-fran.dev/ci.yml?branch=dev&label=CI)](https://github.com/Im-Fran/im-fran.dev/actions/workflows/ci.yml)

</div>

## 📖 Overview

A small site with links to [SpigotMC](https://www.spigotmc.org/members/353854/),
[voxel.shop](https://voxel.shop/user/6851) and [SimpleCoreAPI](https://github.com/Im-Fran/SimpleCoreAPI).
Visitors can buy a coffee with PayPal, leave a public message and, from US$5, get a discount on a
Minecraft plugin. A monthly subscription gives a Supporter role on Discord.

## ✨ Features

- **Coffee with PayPal:** US$3 to US$500, confirmed on the server before anything is rewarded.
- **Coffee wall:** public name, message and amount, with a running total; emails are never shown.
- **Automatic rewards:** thank-you email and single-use voxel.shop coupons.
- **Supporter subscription:** sign in with Discord, pay US$8.99/month with PayPal, get the role and priority support while it is paid, plus one `Super` plugin to keep for every month paid ([setup](docs/DEPLOY.md#supporter-subscriptions)).
- **Pre-rendered pages** served by one Cloudflare Worker.

## 🛠 Tech Stack

| Layer | Technology |
| --- | --- |
| Pages | [Vike](https://vike.dev), React, TypeScript |
| API | Cloudflare Workers |
| Database | Cloudflare D1 |
| Email | Cloudflare Email Service |
| Payments and coupons | PayPal Orders v2, [voxel.shop API](https://voxel.shop/wiki/api) |

## 🎁 Coffee rewards

| Amount | Reward |
| --- | --- |
| US$3 to 4.99 | Thank-you email |
| US$5 to 19.99 | Email and a 40% coupon for one plugin |
| US$20 to 500 | Email and an 80% coupon for one plugin |

Coupons are single use and do not expire.

## 📋 Requirements

- Node.js 22.18 or newer
- [pnpm](https://pnpm.io) (version pinned in `package.json`)
- A PayPal sandbox app for payments

## 🚀 Getting Started

```sh
git clone https://github.com/Im-Fran/im-fran.dev.git
cd im-fran.dev
pnpm install
cp .dev.vars.example .dev.vars
pnpm wrangler d1 migrations apply DB --local
pnpm preview                     # http://localhost:3000, pages and API
```

| Variable in `.dev.vars` | Description |
| --- | --- |
| `PAYPAL_CLIENT_ID`, `PAYPAL_SECRET` | PayPal sandbox app |
| `VOXEL_API_KEY` | voxel.shop key with "Add & Edit Buyers" (it gives access to the whole account) |
| `NOTIFY_EMAIL` | Where failure alerts go |
| `SITE_URL` | Where PayPal returns to: `http://localhost:3000` |
| `SANDBOX_COUPONS` | `true` creates real coupons from sandbox payments |

For hot reload, run `pnpm dev:api` and `pnpm dev` in two terminals.

| Command | What it does |
| --- | --- |
| `pnpm dev` | Pages with hot reload, `/api` proxied to the Worker |
| `pnpm dev:api` | Worker on port 8787 |
| `pnpm preview` | Build, then serve everything from the Worker |
| `pnpm build` | Pre-render into `dist/client` |
| `pnpm typecheck` | Type-check |
| `pnpm test` | Unit and Worker tests |
| `pnpm release X.Y.Z [--dev] [--push]` | Create the tag that deploys |

Local email is logged, not sent. Sandbox payments show a coupon code but do not create it, unless
`SANDBOX_COUPONS=true`.

## 🌐 Deployment

Tags deploy, merges do not: `vX.Y.Z.dev` goes to development (PayPal sandbox) and `vX.Y.Z` to
production (PayPal live). Setup, secrets, CDN, dev data refresh and rollback are in [docs/DEPLOY.md](docs/DEPLOY.md).

## 🛡 Moderation

Messages are published when the payment is confirmed. To hide one:

```sh
pnpm wrangler d1 execute DB --env production --remote --command "UPDATE donations SET hidden = 1 WHERE order_id = 'ORDER_ID'"
```

Refunds are manual: hide the message and delete the coupon in voxel.shop. You get an email when a
coupon or a thank-you could not be delivered; reloading `/thanks?token=ORDER_ID` retries it.

## 🗂 Project layout

```
pages/                 landing page, /thanks, /supporter, /terms, /privacy, styles
components/            coffee dialog, wall, SVG icons
shared/                amount rules and plugin list, used by page and Worker
worker/                API: PayPal, voxel.shop, Discord, email, D1
migrations/            database schema
scripts/               release tag, deploy checks, CDN upload and dev data refresh
wrangler.jsonc         Worker and environment configuration
```

## 🤝 Contributing

See [CONTRIBUTING](.github/CONTRIBUTING.md). Branch off `dev` and open a PR.

## 🔒 Security

Report vulnerabilities through the [Security Policy](.github/SECURITY.md).

---

<div align="center">
Made with ☕ by <a href="https://franciscosolis.cl">Fran</a>
</div>
