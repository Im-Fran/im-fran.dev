#!/usr/bin/env node
/**
 * Replaces the development database with an anonymized copy of production, and copies the
 * production CDN bucket into the development one.
 *
 *   node scripts/refresh-dev-data.mjs            # remote: what the "Refresh dev data" workflow runs
 *   node scripts/refresh-dev-data.mjs --local    # rehearsal against the local wrangler databases
 *
 * Production is only ever read. The data is anonymized in an in-memory SQLite on this machine and
 * the development database is replaced by one SQL file (drops, schema and rows), which D1 imports
 * atomically. It is applied to a copy of the development database here before anything is written.
 *
 * This repository is public, so the workflow logs are too: nothing read from a database is printed.
 */
import { execFileSync } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const PROD = { name: 'im-fran', env: 'production', bucket: 'im-fran-cdn' }
const DEV = { name: 'im-fran-dev', env: 'development', bucket: 'im-fran-cdn-dev' }

/** An error written here, so known not to carry a value read from a database. */
class SafeError extends Error {}

/* ── Classification ────────────────────────────────────────────────────────── */

/**
 * Every table and column of the database: `keep` lists the columns copied as they are, `columns` has
 * the anonymizer of each other one. A table or column missing from here aborts the run (and fails the
 * test in CI), so a migration cannot leak a new column by being forgotten.
 */
export const createRules = (secret = randomBytes(32)) => {
  const hash = (value) => createHmac('sha256', secret).update(String(value)).digest('hex')
  // NULL and '' mean something (no email, anonymous donor), so they stay.
  const fake = (make) => (value) => (value === null || value === '' ? value : make(hash(value)))

  // Each function is shared by every table that holds that value, so the rows still match.
  // The prefix stays: `M-` marks a subscription given by hand, which is never looked up in PayPal.
  const subscriptionId = (value) => fake((h) => `${String(value).startsWith('M-') ? 'M' : 'I'}-${h.slice(0, 12).toUpperCase()}`)(value)
  // Development shares the Discord server and role with production: a real id here would let
  // it give or take the role of a real person.
  const discordId = fake((h) => `9${String(BigInt(`0x${h.slice(0, 16)}`) % 10n ** 17n).padStart(17, '0')}`)

  const voxelUserId = fake((h) => Number.parseInt(h.slice(0, 8), 16))

  return {
    d1_migrations: { keep: ['id', 'name', 'applied_at'], columns: {} },
    donations: {
      keep: ['status', 'amount_cents', 'resource_id', 'coupon_created_at', 'hidden', 'email_sent_at', 'created_at'],
      columns: {
        order_id: fake((h) => h.slice(0, 17).toUpperCase()),
        name: fake((h) => `Persona ${h.slice(0, 6)}`),
        message: fake(() => 'redacted'),
        email: fake((h) => `dev+${h.slice(0, 12)}@example.com`),
        coupon_code: fake((h) => `COFFEE-${h.slice(0, 10).toUpperCase()}`),
      },
    },
    subscriptions: {
      keep: ['status', 'paid_until', 'revoked_at', 'welcomed_at', 'alerted_at', 'checked_at', 'created_at'],
      columns: {
        id: subscriptionId,
        discord_id: discordId,
        has_role: () => 0,
        note: fake(() => 'redacted'),
      },
    },
    accounts: {
      keep: [],
      columns: {
        discord_id: discordId,
        display_name: fake((h) => `Persona ${h.slice(0, 6)}`),
        email: fake((h) => `dev+${h.slice(0, 12)}@example.com`),
        voxel_user_id: voxelUserId,
        voxel_username: fake((h) => `user_${h.slice(0, 8)}`),
      },
    },
    payments: {
      keep: ['paid_at', 'resource_id', 'claimed_at', 'unlocked_at', 'voided_at', 'emailed_at'],
      columns: { subscription_id: subscriptionId, discord_id: discordId, voxel_user_id: voxelUserId },
    },
  }
}

/* ── SQL ───────────────────────────────────────────────────────────────────── */

const quoteName = (name) => `"${name.replaceAll('"', '""')}"`

const literal = (value) => {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'number' || typeof value === 'bigint') return String(value)
  if (value instanceof Uint8Array) return `X'${Buffer.from(value).toString('hex')}'`
  return `'${String(value).replaceAll("'", "''")}'`
}

const objectsOf = (db) =>
  db
    .prepare('SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL')
    .all()
    .filter(({ name }) => !name.startsWith('sqlite_') && !name.startsWith('_cf_'))

/** The SQL that turns `dev` into an anonymized `prod`, and how many rows each table gets. */
// ponytail: tables are dropped and filled in any order; sort by foreign keys when the schema gets one.
export function buildImport({ prod, dev, rules = createRules() }) {
  const tables = objectsOf(prod).filter(({ type }) => type === 'table')

  const missing = []
  for (const { name } of tables) {
    if (!rules[name]) {
      missing.push(name)
      continue
    }
    for (const { name: column } of prod.prepare('SELECT name FROM pragma_table_info(?)').all(name)) {
      if (!rules[name].keep.includes(column) && !rules[name].columns[column]) missing.push(`${name}.${column}`)
    }
  }
  if (missing.length) throw new SafeError(`unclassified in scripts/refresh-dev-data.mjs: ${missing.join(', ')}`)

  const statements = ['PRAGMA defer_foreign_keys = TRUE']
  const counts = {}

  // Views and triggers first: they can name the tables. Indexes go with their table.
  const old = objectsOf(dev)
  for (const type of ['view', 'trigger', 'table']) {
    for (const object of old.filter((o) => o.type === type)) statements.push(`DROP ${type.toUpperCase()} ${quoteName(object.name)}`)
  }

  for (const table of tables) statements.push(table.sql)
  for (const { name } of tables) {
    const rows = prod.prepare(`SELECT * FROM ${quoteName(name)}`).all()
    for (const row of rows) {
      const next = Object.entries(row).map(([column, value]) => {
        const anonymize = rules[name].columns[column]
        return [column, anonymize ? anonymize(value) : value]
      })
      statements.push(
        `INSERT INTO ${quoteName(name)} (${next.map(([column]) => quoteName(column)).join(', ')}) VALUES (${next.map(([, value]) => literal(value)).join(', ')})`,
      )
    }
    if (name !== 'd1_migrations') counts[name] = rows.length
  }

  // Indexes, triggers and views last, so they are checked against (and never fire on) finished rows.
  for (const object of objectsOf(prod)) if (object.type !== 'table') statements.push(object.sql)

  return { sql: statements.map((statement) => `${statement};\n`).join(''), counts }
}

/* ── CDN ───────────────────────────────────────────────────────────────────── */

/** Copies every object of `from` into `to`. Nothing is deleted: a newer dev deploy keeps its files. */
export async function copyBucket({ from, to, account, token, fetcher = fetch }) {
  const bucket = (name) => `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${name}/objects`
  const call = async (url, init = {}) => {
    const response = await fetcher(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } })
    if (!response.ok) throw new SafeError(`R2 ${init.method ?? 'GET'} answered ${response.status}`)
    return response
  }

  let cursor = ''
  let copied = 0
  do {
    const page = await (await call(`${bucket(from)}?per_page=1000${cursor && `&cursor=${encodeURIComponent(cursor)}`}`)).json()
    for (const { key, http_metadata: metadata = {} } of page.result) {
      const path = key.split('/').map(encodeURIComponent).join('/')
      const body = await (await call(`${bucket(from)}/${path}`)).arrayBuffer()
      const headers = {}
      if (metadata.contentType) headers['content-type'] = metadata.contentType
      if (metadata.cacheControl) headers['cache-control'] = metadata.cacheControl
      await call(`${bucket(to)}/${path}`, { method: 'PUT', headers, body })
      copied += 1
    }
    cursor = page.result_info?.is_truncated ? page.result_info.cursor : ''
  } while (cursor)
  return copied
}

/* ── Wrangler ──────────────────────────────────────────────────────────────── */

async function main(local) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env
  if (!local && !(account && token)) throw new SafeError('set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN')

  const root = fileURLToPath(new URL('..', import.meta.url))
  const directory = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'refresh-dev-'))

  // Output is captured and dropped: a failing command can quote rows, and these logs are public.
  const wrangler = (step, { env }, args) => {
    try {
      execFileSync('pnpm', ['wrangler', 'd1', ...args, '--env', env, local ? '--local' : '--remote'], {
        cwd: root,
        stdio: 'pipe',
        maxBuffer: 64 * 1024 * 1024,
      })
    } catch (error) {
      throw new SafeError(`${step} failed (exit code ${error.status})`)
    }
  }

  const load = (database) => {
    const file = join(directory, `${database.name}.sql`)
    wrangler(`export of ${database.name}`, database, ['export', database.name, '--output', file, '--skip-confirmation'])
    const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false })
    try {
      db.exec(readFileSync(file, 'utf8'))
    } catch (error) {
      throw new SafeError(`loading the export of ${database.name} failed: ${error.errstr ?? 'unreadable file'}`)
    }
    rmSync(file)
    return db
  }

  try {
    const dev = load(DEV)
    const { sql, counts } = buildImport({ prod: load(PROD), dev })

    // Rehearsal on the copy of dev: what fails here never reaches D1.
    try {
      dev.exec(`PRAGMA foreign_keys = ON; BEGIN; ${sql} COMMIT;`)
    } catch (error) {
      throw new SafeError(`rehearsing the import failed: ${error.errstr ?? 'SQL error'}`)
    }

    const file = join(directory, 'import.sql')
    writeFileSync(file, sql, { mode: 0o600 })
    wrangler(`import into ${DEV.name}`, DEV, ['execute', DEV.name, '--file', file, '--yes'])
    for (const [table, count] of Object.entries(counts)) console.log(`${table}: ${count} rows`)
    // Development may be ahead of production.
    wrangler(`migrations of ${DEV.name}`, DEV, ['migrations', 'apply', DEV.name])

    if (!local) console.log(`CDN: ${await copyBucket({ from: PROD.bucket, to: DEV.bucket, account, token })} objects copied`)
    console.log('Development data refreshed.')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.includes('--local'))
  } catch (error) {
    // A stray `TypeError` or `JSON.parse` message can quote a production value.
    const message = error instanceof SafeError ? error.message : `${error.name}, details withheld from a public log`
    console.error(`::error::${message}`)
    process.exit(1)
  }
}
