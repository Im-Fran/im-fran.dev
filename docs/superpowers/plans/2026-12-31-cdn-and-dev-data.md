# CDN and dev data refresh Implementation Plan

**Goal:** Serve images and fonts from R2, and replace the development data with an anonymized
copy of production on demand.

**Architecture:** Static files are imported through Vite (hashed names). A build with `CDN_URL`
points them at the CDN, and the deploy uploads them before publishing. The refresh is one Node
script run by a manual workflow.

**Spec:** `docs/superpowers/specs/2026-12-31-cdn-and-dev-data-design.md`

## Global Constraints

- JS and CSS stay on the Worker.
- Buckets `im-fran-cdn-dev` / `im-fran-cdn`; domains `cdn-dev.im-fran.dev` / `cdn.im-fran.dev`.
- No new dependencies. Logs carry table names and counts only.

## Review Focus

- A migration adds a column nobody classified: the refresh must abort (test from the real migrations).
- A file type in the build with no known content type: the upload must fail, not guess.
- Empty production tables or empty dev database: the import still works.
- `coupon_code` NULL or repeated: stays NULL or stays unique.
- Build without `CDN_URL`: relative URLs, as today.

## Tasks

- [ ] **1. CDN.** `assets/` (avatar, favicon, fonts), `pages/fonts.css`, `+Head.tsx`, the two pages,
  `vite.config.ts` (`experimental.renderBuiltUrl`), `scripts/cdn-upload.mjs <bucket> [dir]` with test,
  `deploy.yml`.
- [ ] **2. Refresh.** `scripts/refresh-dev-data.mjs` (`buildImport({ prod, dev })`, `--local`),
  `scripts/refresh-dev-data.test.mjs`, `.github/workflows/refresh-dev-data.yml`.
- [ ] **3. Docs.** `docs/DEPLOY.md`: buckets, CORS, token permissions, `refresh-dev` environment.
- [ ] **4. Verify.** `pnpm typecheck && pnpm test`, both builds, `--local` rehearsal.
