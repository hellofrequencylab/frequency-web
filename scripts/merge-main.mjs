#!/usr/bin/env node
// HYG-273. `pnpm merge:main` — bring main into the current branch and settle the one-line list conflicts
// that parallel theme branches always hit, token by token against the merge base (scripts/lib/merge-lists.mjs).
//
//   pnpm merge:main                 fetch origin main, merge it, resolve one-line list hunks, commit
//   pnpm merge:main -- --no-fetch   merge the local origin/main as it is
//   pnpm merge:main -- --base <ref> merge another ref
//
// It never guesses: a hunk that spans several lines, or where both sides changed the same tokens, is left in
// the file with its markers, the merge is left open, and the script exits 1 naming each one. A resolved file
// must still parse (TypeScript's parser for .ts/.tsx, `node --check` for .js/.mjs) or the file is put back
// with its markers. It prints every line it settled, so read them before you push.
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolveText } from './lib/merge-lists.mjs'

const args = process.argv.slice(2)
const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'origin/main'
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()

if (git('status', '--porcelain', '--untracked-files=no')) {
  console.error('merge:main: commit or stash your changes first.')
  process.exit(1)
}
if (!args.includes('--no-fetch') && base === 'origin/main') git('fetch', '--quiet', 'origin', 'main')

const merge = spawnSync('git', ['-c', 'merge.conflictStyle=diff3', 'merge', '--no-edit', '--no-commit', base], { encoding: 'utf8' })
const conflicted = git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean)
if (merge.status !== 0 && !conflicted.length) {
  process.stderr.write(merge.stdout + merge.stderr)
  process.exit(1)
}

let ts = null
const parses = (file, text) => {
  if (/\.(c|m)?js$/.test(file)) return spawnSync(process.execPath, ['--check', '--input-type=module'], { input: text }).status === 0
  if (!/\.(ts|tsx|mts|cts)$/.test(file)) return true
  ts ??= createRequire(import.meta.url)('typescript')
  const out = ts.transpileModule(text, { fileName: file, reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.Preserve } })
  return !out.diagnostics?.length
}

const settled = []
const left = []
for (const file of conflicted) {
  const before = readFileSync(file, 'utf8')
  const { text, resolved, left: open } = resolveText(before)
  if (!resolved) {
    left.push(`${file}: ${open} hunk(s) need a person`)
    continue
  }
  if (!open && !parses(file, text)) {
    left.push(`${file}: the settled text does not parse, left as git wrote it`)
    continue
  }
  writeFileSync(file, text)
  if (open) left.push(`${file}: ${open} hunk(s) need a person (${resolved} settled)`)
  else git('add', file)
  settled.push(`${file}: ${resolved} hunk(s) settled`)
}

for (const s of settled) console.log(`  settled  ${s}`)
if (settled.length) console.log(`\n${git('diff', '--cached', '--stat', 'HEAD', '--', ...conflicted.filter((f) => settled.some((s) => s.startsWith(f + ':'))))}`)
if (left.length) {
  for (const l of left) console.error(`  LEFT     ${l}`)
  console.error('\nmerge:main: the merge is still open. Resolve the files marked LEFT (keep both sides\' entries), then `git add` and `git commit`.')
  process.exit(1)
}
git('commit', '--no-edit', '--quiet')
console.log(`merge:main: merged ${base}${conflicted.length ? `, ${conflicted.length} file(s) settled by token` : ', no conflicts'}. Read the settled lines above, run their probes, then push.`)
