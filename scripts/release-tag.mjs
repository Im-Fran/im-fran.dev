#!/usr/bin/env node
// Creates (and optionally pushes) the tag that starts a deploy.
//   release-tag.mjs 1.4.0                  -> v1.4.0      (production)
//   release-tag.mjs 1.4.0 --dev            -> v1.4.0.dev  (development)
//   release-tag.mjs 1.4.0 [--dev] --push   asks before pushing
// RELEASE_BRANCH: integration branch (default: origin's HEAD).
// RELEASE_REF: commit to tag (default: tip of that branch).
import { execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { resolveTarget } from './resolve-target.mjs'

// Arguments go to git as an array, never through a shell.
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const succeeds = (...args) => {
  try {
    git(...args)
    return true
  } catch {
    return false
  }
}

function die(message) {
  console.error(`error: ${message}`)
  process.exit(1)
}

// Resolves to '' when input is closed, so no answer never means yes.
const ask = (question) =>
  new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    rl.on('close', () => resolve(''))
    rl.question(question, (answer) => {
      resolve(answer)
      rl.close()
    })
  })

async function main(args) {
  let version = ''
  let suffix = ''
  let push = false
  for (const arg of args) {
    if (arg === '--dev') suffix = '.dev'
    else if (arg === '--push') push = true
    else if (arg.startsWith('-')) die(`unknown option ${arg}`)
    else if (version) die('one version only')
    else version = arg.replace(/^v/, '')
  }
  if (!version) die('usage: release-tag.mjs X.Y.Z [--dev] [--push]')
  if (version.endsWith('.dev')) die('use --dev instead of typing the suffix')

  const tag = `v${version}${suffix}`
  const target = resolveTarget(tag)

  let branch = process.env.RELEASE_BRANCH
  if (!branch && succeeds('symbolic-ref', 'refs/remotes/origin/HEAD')) {
    branch = git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').replace(/^origin\//, '')
  }
  if (!branch) die('set RELEASE_BRANCH')

  git('fetch', '--quiet', '--tags', 'origin', branch)
  const ref = process.env.RELEASE_REF || `origin/${branch}`
  const sha = git('rev-parse', '--verify', `${ref}^{commit}`)
  if (!succeeds('merge-base', '--is-ancestor', sha, `origin/${branch}`)) die(`${sha} is not on origin/${branch}`)
  if (git('tag', '--list', tag)) die(`${tag} already exists locally`)
  if (git('ls-remote', '--tags', 'origin', `refs/tags/${tag}`)) die(`${tag} already exists on origin`)

  console.log(`${tag} -> ${target}`)
  console.log(git('log', '-1', '--format=commit %h %s', sha))
  git('tag', '-a', tag, sha, '-m', tag)

  if (!push) return console.log(`push it with: git push origin ${tag}`)
  const answer = await ask(`Push ${tag}? It starts a ${target} deploy and cannot be moved. [y/N] `)
  if (answer !== 'y') return console.log(`not pushed; delete it with: git tag -d ${tag}`)
  git('push', 'origin', tag)
  console.log(`pushed ${tag}`)
}

await main(process.argv.slice(2)).catch((error) => die(error.stderr?.trim() || error.message))
