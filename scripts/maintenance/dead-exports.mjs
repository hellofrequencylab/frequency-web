// Exact-identifier dead-export index for lib/** (SCAN-502, ADR-1145).
//
// Run it: `node scripts/maintenance/dead-exports.mjs`. It is a REPORT, not a gate — it exits 0 with
// a list, and deliberately fails ONLY when its own walk stops descending.
//
// 🔴 THE PITFALL THIS FILE EXISTS TO AVOID. SCAN-502's first pass read only .ts/.tsx and scored
// lib/help/drift.ts and lib/ai/autodoc.ts as FULLY DEAD. Both are LIVE, consumed by scripts/*.mts.
// A sweep run on that output deletes working code. CONSUMER_EXT below is therefore the load-bearing
// line: every extension that can reference a lib identifier has to be in it.
//
// ⚠️ AND A DEAD EXPORT IS NOT AUTOMATICALLY DEAD CODE. The 2026-08-25 classification split the
// unreferenced lib exports four ways, and only two of the four are safe to sweep:
//   · BUILT BUT NEVER WIRED — a finished capability with no caller. Deleting it removes working code
//     and the only record the capability exists. A product question, not hygiene.
//   · DECLARED CONTRACT / PUBLIC SURFACE — an export in a module literally named `types.ts`, or one
//     whose own doc names the later phase that consumes it. "Nothing imports it yet" is not "nothing
//     should". These need a per-item ruling; they are what this report mostly surfaces today.
//   · GENUINELY RETIRED, WITH A STALE DOC — the code is dead AND its comment advertises a feature
//     that no longer exists, which is how it reads as a gap when it is not. Delete the comment too.
//   · CONVENIENCE WRAPPERS — a thin delegate over a live sibling. Dropping the `export` keyword (or
//     the wrapper) is the whole change.
// So read the report, then read each export. The report ranks; it does not decide.
//
// 🔴 DO NOT CITE A SYMBOL HERE AS A LIVE EXAMPLE. This block named `runContestSweep` and
// `spaceTrailingProcessedCents`; both were removed (SCAN-510, and SCAN-502's own sweep), and the
// comment went on pointing at them — a maintenance script that misdescribes the tree it measures.
// Name the CATEGORY, and let a run of the script supply the current members.
// 🔴 THE PITFALL SCAN-502 RECORDS: a scan that only reads .ts/.tsx scores lib/help/drift.ts and
// lib/ai/autodoc.ts as fully dead. They are LIVE, consumed by scripts/*.mts. Any consumer extension
// left out of this list turns a live module into a deletion.
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { readRepoText } from '../lib/repo-file.mjs'

const ROOT = process.cwd()
const SKIP = new Set(['node_modules', '.next', '.git', 'dist', 'build', '.vercel', 'coverage'])
const CONSUMER_EXT = /\.(ts|tsx|mts|cts|cjs|mjs|js|jsx|yml|yaml|json|md|sql)$/

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

// The ASCII classes match /[A-Za-z_$][\w$]*/g exactly. In particular a
// leading digit is skipped, never a reason to discard the identifier after it.
// A hash only selects candidates. Length and source equality decide every hit.
export function createExportIndex(declared) {
  const kind = new Uint8Array(65536)
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$') kind[c.charCodeAt(0)] = 2
  for (const c of '0123456789') kind[c.charCodeAt(0)] = 1

  const rows = []
  const buckets = new Int32Array(65536).fill(-1)
  const next = new Int32Array(declared.size)
  for (const [ident, home] of declared) {
    if (home === null) continue // ambiguous declarations cannot be attributed
    let hash = 0
    for (let i = 0; i < ident.length; i++) hash = (hash * 31 + ident.charCodeAt(i)) & 65535
    next[rows.length] = buckets[hash]
    buckets[hash] = rows.length
    rows.push({ ident, home, outside: false, inHome: 0 })
  }

  function consume(file, src) {
    let pos = 0
    while (pos < src.length) {
      const first = src.charCodeAt(pos++)
      if (kind[first] !== 2) continue
      const start = pos - 1
      let hash = first
      while (pos < src.length) {
        const code = src.charCodeAt(pos)
        if (!kind[code]) break
        hash = (hash * 31 + code) & 65535
        pos++
      }
      let prev = -1
      for (let i = buckets[hash]; i !== -1; i = next[i]) {
        const row = rows[i]
        if (pos - start !== row.ident.length || !src.startsWith(row.ident, start)) {
          prev = i
          continue
        }
        if (file === row.home) row.inHome++
        else {
          // The report needs home counts only for dead names. A first
          // outside reference proves liveness even if the home comes later.
          row.outside = true
          if (prev === -1) buckets[hash] = next[i]
          else next[prev] = next[i]
        }
        break
      }
    }
  }
  return { rows, consume }
}

function main() {
  const all = walk(ROOT)
  if (all.length < 2000) { console.error(`only ${all.length} files walked — the walk is not descending`); process.exit(1) }
  const consumers = all.filter((f) => CONSUMER_EXT.test(f))
  const libFiles = all.filter((f) => /\/lib\/.*\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f))

  // Exported value/type identifiers, per file.
  const EXPORT_RE = /^export\s+(?:async\s+)?(?:function|const|let|var|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm
  const declared = new Map() // ident -> file, or null for duplicate declarations
  // A declaration file is also a consumer. Use the same bytes for both
  // stages of this scan, releasing each file as its tokens are consumed.
  const modules = new Map()
  for (const f of libFiles) {
    const src = readRepoText(f)
    modules.set(f, src)
    for (const m of src.matchAll(EXPORT_RE)) declared.set(m[1], declared.has(m[1]) ? null : f)
  }

  const { rows, consume } = createExportIndex(declared)
  for (const f of consumers) {
    let src
    try { src = modules.get(f) ?? readRepoText(f) } catch { continue }
    modules.delete(f)
    consume(f, src)
  }
  const dead = rows.filter((r) => !r.outside)
  for (const row of dead) row.home = path.relative(ROOT, row.home)
  const declOnly = dead.filter((r) => r.inHome <= 1)   // 1 = the declaration itself
  console.log(`walked ${all.length} files · ${consumers.length} consumers · ${libFiles.length} lib modules`)
  console.log(`unique attributable exports: ${rows.length}`)
  console.log(`dead outside their own file: ${dead.length}`)
  console.log(`DECLARATION-ONLY (safe-delete candidates): ${declOnly.length}`)
  console.log('')
  for (const r of declOnly.sort((a, b) => a.home.localeCompare(b.home)).slice(0, 60)) {
    console.log(`  ${r.home}  ::  ${r.ident}`)
  }
  // `--all` lists every export dead outside its own file (the count the SCAN-502 probe caps at 150),
  // not only the declaration-only ones, so a sweep can see which modules carry them.
  if (process.argv.includes('--all')) {
    console.log('\nDEAD OUTSIDE THEIR OWN FILE:')
    for (const r of dead.sort((a, b) => a.home.localeCompare(b.home) || a.ident.localeCompare(b.ident))) {
      console.log(`  ${r.home}  ::  ${r.ident}`)
    }
  }
}

if (import.meta.main ?? process.argv[1]?.endsWith('dead-exports.mjs')) main()
