import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = (name) => fileURLToPath(new URL(name, import.meta.url))
const run = (name, args, options = {}) => spawnSync(process.execPath, [script(name), ...args], { encoding: 'utf8', ...options })

test('resolve-target maps only the two tag shapes', () => {
  assert.equal(run('resolve-target.mjs', ['v1.4.0']).stdout, 'production\n')
  assert.equal(run('resolve-target.mjs', ['v1.4.0.dev']).stdout, 'development\n')
  for (const bad of ['', 'v1.4.0-dev', '1.4.0', 'v1.4', 'v1.4.0.DEV', 'v1.4.0.dev\n', 'v1.4.0; rm -rf /']) {
    const result = run('resolve-target.mjs', [bad])
    assert.equal(result.status, 1, JSON.stringify(bad))
    assert.equal(result.stdout, '')
  }
})

function repo() {
  const root = mkdtempSync(join(tmpdir(), 'release-'))
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com',
    RELEASE_BRANCH: 'dev',
  }
  const cwd = join(root, 'work')
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' })
  execFileSync('git', ['init', '-q', '--bare', '-b', 'dev', join(root, 'origin')], { env })
  execFileSync('git', ['clone', '-q', join(root, 'origin'), cwd], { env, stdio: 'ignore' })
  git('commit', '-q', '--allow-empty', '-m', 'first')
  git('push', '-q', 'origin', 'HEAD:dev')
  const release = (args, input) => run('release-tag.mjs', args, { cwd, env, input })
  const remoteTags = () => git('ls-remote', '--tags', 'origin')
  return { git, release, remoteTags }
}

test('release-tag creates the tag locally and does not push by default', () => {
  const { git, release, remoteTags } = repo()
  const result = release(['1.0.0', '--dev'])
  assert.equal(result.status, 0, result.stderr)
  assert.equal(git('tag', '--list').trim(), 'v1.0.0.dev')
  assert.equal(remoteTags(), '')
})

test('--push sends the tag only after a yes', () => {
  const no = repo()
  assert.equal(no.release(['1.0.0', '--push'], 'n\n').status, 0)
  assert.equal(no.remoteTags(), '')

  const closed = repo()
  assert.equal(closed.release(['1.0.0', '--push'], '').status, 0)
  assert.equal(closed.remoteTags(), '')

  const yes = repo()
  assert.equal(yes.release(['v1.0.0', '--push'], 'y\n').status, 0)
  assert.match(yes.remoteTags(), /refs\/tags\/v1\.0\.0/)
})

test('release-tag refuses existing tags and bad arguments', () => {
  const { git, release } = repo()
  release(['1.0.0'])
  assert.match(release(['1.0.0']).stderr, /already exists/)
  git('push', '-q', 'origin', 'v1.0.0')
  git('tag', '-d', 'v1.0.0')
  assert.equal(release(['1.0.0']).status, 1)
  for (const args of [[], ['1.0.0.dev'], ['1.0.0', '2.0.0'], ['1.0.0', '--force'], ['abc']]) {
    assert.equal(release(args).status, 1, args.join(' '))
  }
})

test('release-tag refuses a commit that is not on the release branch', () => {
  const { git } = repo()
  git('commit', '-q', '--allow-empty', '-m', 'unmerged')
  const sha = git('rev-parse', 'HEAD').trim()
  const result = spawnSync(process.execPath, [script('release-tag.mjs'), '1.0.0'], {
    cwd: git('rev-parse', '--show-toplevel').trim(),
    env: { ...process.env, RELEASE_BRANCH: 'dev', RELEASE_REF: sha },
    encoding: 'utf8',
  })
  assert.match(result.stderr, /is not on origin\/dev/)
})
