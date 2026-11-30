#!/usr/bin/env node
// HYG-255: the history fetch that arms check:shipped-ids still delivers the window when the
// in-place commits-only fetch fails every try. On 2026-11-29 four pushes to main went red because
// the runner's own index-pack aborted while repacking "local links"; retrying in place failed the
// same way. This probe runs the real step from ci.yml against a local origin, with every in-place
// `git fetch` forced to fail, and passes only when the checkout then reaches the whole history.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const yml = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8')
const start = yml.indexOf('      - name: Fetch base history for check:shipped-ids')
const run = start === -1 ? -1 : yml.indexOf('        run: |\n', start)
const end = yml.indexOf('\n      - name:', start + 10)
if (start === -1 || run === -1 || run > end) {
  console.error('HYG-255 FAIL: the "Fetch base history for check:shipped-ids" step is missing from ci.yml')
  process.exit(1)
}
const step = yml.slice(run + '        run: |\n'.length, end).split('\n').map((l) => l.slice(10)).join('\n')

const tmp = mkdtempSync(path.join(tmpdir(), 'hyg255-'))
const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', HOME: tmp, GIT_TERMINAL_PROMPT: '0' }
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
let failure = ''
try {
  const src = path.join(tmp, 'origin')
  mkdirSync(src)
  git(src, 'init', '-q', '-b', 'main')
  git(src, 'config', 'uploadpack.allowFilter', 'true')
  for (let i = 0; i < 24; i++) {
    writeFileSync(path.join(src, 'f.txt'), `${i}\n`)
    git(src, 'add', 'f.txt')
    git(src, 'commit', '-q', '-m', `commit ${i}`)
  }
  const work = path.join(tmp, 'work')
  git(tmp, 'clone', '-q', '--depth', '1', '--no-tags', '--single-branch', '-b', 'main', `file://${src}`, work)
  const sha = git(work, 'rev-parse', 'HEAD')
  const stub = 'git(){ if [ "$1" = fetch ]; then return 1; fi; command git "$@"; }\nsleep(){ :; }\n'
  writeFileSync(path.join(tmp, 'step.sh'), stub + step)
  mkdirSync(path.join(tmp, 'rt'))
  try {
    execFileSync('bash', ['-e', path.join(tmp, 'step.sh')], {
      cwd: work,
      env: { ...env, GITHUB_SHA: sha, RUNNER_TEMP: path.join(tmp, 'rt'), GITHUB_STEP_SUMMARY: path.join(tmp, 'summary.md') },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (e) {
    failure = `with every in-place fetch failing, the step exits ${e.status} instead of falling back`
  }
  if (!failure) {
    const head = Number(git(work, 'rev-list', '--count', 'HEAD'))
    const base = Number(git(work, 'rev-list', '--count', 'origin/main'))
    if (head !== 24 || base !== 24) failure = `after the fallback HEAD reaches ${head} and origin/main ${base} of 24 commits`
    else if (!readFileSync(path.join(tmp, 'summary.md'), 'utf8').includes('side-repository fallback')) failure = 'the fallback fired without saying so in the step summary'
  }
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
if (failure) {
  console.error(`HYG-255 FAIL: ${failure}`)
  process.exit(1)
}
console.log('HYG-255 ok: a failed in-place history fetch falls back to a side repository and the checkout reaches the whole window')
