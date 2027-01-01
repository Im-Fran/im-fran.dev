import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { buildImport, copyBucket } from './refresh-dev-data.mjs'

// Built from the real migrations, so a new column nobody classified fails here.
const database = () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP)')
  for (const file of readdirSync('migrations').sort()) db.exec(readFileSync(`migrations/${file}`, 'utf8'))
  return db
}

test('replaces dev with anonymized production rows', () => {
  const prod = database()
  prod.exec(`
    INSERT INTO donations VALUES ('ORDER-REAL', 'paid', 500, 'Jane Doe', 'call me', 7, 'COFFEE-REAL', 'x', 'jane@real.cl', 0, 'x', '2026-01-01');
    INSERT INTO donations VALUES ('ORDER-ANON', 'created', 100, '', '', NULL, NULL, NULL, NULL, 0, NULL, '2026-01-02');
    INSERT INTO subscriptions VALUES ('I-REAL', '123456789012345678', 'ACTIVE', NULL, 1, NULL, NULL, NULL, 'x', 'x', NULL);
    INSERT INTO subscriptions VALUES ('I-OLD', '123456789012345678', 'CANCELLED', NULL, 0, NULL, NULL, NULL, 'x', 'x', NULL);
    INSERT INTO subscriptions VALUES ('M-REAL', '123456789012345678', 'GRANT', 'x', 0, NULL, NULL, NULL, 'x', 'x', 'Jane paid cash');
    INSERT INTO accounts VALUES ('123456789012345678', 'Jane', 'jane@real.cl', 567491, 'janevoxel');
    INSERT INTO payments VALUES ('I-REAL', '2026-01-01', '123456789012345678', 1478, 567491, NULL, NULL, NULL, NULL);
  `)
  const dev = database()
  dev.exec(`CREATE TABLE only_in_dev (a); CREATE VIEW dev_view AS SELECT a FROM only_in_dev;
    INSERT INTO donations (order_id, amount_cents, name, message, created_at) VALUES ('DEV', 1, 'dev', '', 'x')`)

  const { sql, counts } = buildImport({ prod, dev })
  for (const secret of ['ORDER-REAL', 'Jane', 'call me', 'COFFEE-REAL', 'real.cl', 'I-REAL', 'M-REAL', '123456789012345678', '567491', 'janevoxel']) {
    assert.ok(!sql.includes(secret), secret)
  }
  dev.exec(sql)

  assert.deepEqual(counts, { donations: 2, subscriptions: 3, accounts: 1, payments: 1 })
  const [payment] = dev.prepare('SELECT * FROM payments').all()
  assert.ok(dev.prepare('SELECT 1 FROM subscriptions WHERE id = ? AND discord_id = ?').get(payment.subscription_id, payment.discord_id))
  assert.equal(dev.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('only_in_dev', 'dev_view')").get().n, 0)
  const [paid, anonymous] = dev.prepare('SELECT * FROM donations ORDER BY created_at').all()
  assert.equal(paid.amount_cents, 500)
  assert.match(paid.email, /^dev\+\w+@example\.com$/)
  assert.deepEqual([anonymous.name, anonymous.email, anonymous.coupon_code], ['', null, null])
  const subscriptions = dev.prepare('SELECT * FROM subscriptions').all()
  assert.equal(new Set(subscriptions.map((s) => s.discord_id)).size, 1)
  assert.match(subscriptions[0].discord_id, /^9\d{17}$/)
  assert.ok(subscriptions.every((s) => s.has_role === 0))
  assert.match(subscriptions.find((s) => s.status === 'GRANT').id, /^M-/)
})

test('works with an empty production and an empty dev', () => {
  const dev = new DatabaseSync(':memory:')
  const { sql, counts } = buildImport({ prod: database(), dev })
  dev.exec(sql)
  assert.deepEqual(counts, { donations: 0, subscriptions: 0, accounts: 0, payments: 0 })
})

test('refuses to run with a column nobody classified', () => {
  const prod = database()
  prod.exec('ALTER TABLE donations ADD COLUMN phone TEXT; CREATE TABLE secrets (a)')
  assert.throws(() => buildImport({ prod, dev: database() }), /donations\.phone, secrets/)
})

test('copies every page of the bucket, with its metadata', async () => {
  const puts = []
  const fetcher = async (url, init) => {
    if (init.method === 'PUT') return puts.push([url.split('/r2/buckets/')[1], init.headers['content-type']]), new Response('{}')
    if (!url.includes('?')) return new Response('bytes')
    const second = url.includes('cursor=next')
    return Response.json({
      result: [{ key: second ? 'b.png' : 'dir/a file.png', http_metadata: { contentType: 'image/png' } }],
      result_info: second ? { is_truncated: false } : { is_truncated: true, cursor: 'next' },
    })
  }
  assert.equal(await copyBucket({ from: 'prod', to: 'dev', account: 'a', token: 't', fetcher }), 2)
  assert.deepEqual(puts, [['dev/objects/dir/a%20file.png', 'image/png'], ['dev/objects/b.png', 'image/png']])
})
