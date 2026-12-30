# Contributing

## Ground rules

- No tracking, and no personal data beyond what a coffee needs.
- Secrets stay in Worker secrets and `.dev.vars`, never in the code.
- Add a dependency only when a few lines of code cannot do the job.

## Setup

```sh
pnpm install
pnpm preview
```

See the [README](../README.md#getting-started) for keys and the local database.

The project layout is described in the [README](../README.md#project-layout).

## Branches and commits

Branch off `dev`, the default branch, as `<type>/<short-description>`:

```sh
git checkout dev && git pull
git checkout -b feat/new-link
```

Commits follow [Conventional Commits](https://www.conventionalcommits.org), in English.
Pull requests are merged with a merge commit, so every commit must follow the convention.

## Opening a pull request

1. Make sure `pnpm typecheck`, `pnpm test` and `pnpm build` pass.
2. Open a PR against `dev` and fill in the template.
3. Attach screenshots for visual changes, on desktop and mobile widths.

Security problems go through [SECURITY.md](SECURITY.md), never a public issue.
Taking part means following the [Code of Conduct](CODE_OF_CONDUCT.md).
