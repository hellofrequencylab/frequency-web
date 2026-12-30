// SEC-089: repo tooling reads files only through scripts/lib/repo-file.mjs, which refuses paths that
// resolve outside the checkout (Aikido 1597258199/205/210). Static wiring checks plus a live refusal.
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { repoPath } from '../lib/repo-file.mjs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const fail = (m) => { console.error(`SEC-089: ${m}`); process.exit(1) }

const ctx = read('scripts/lib/probe-context.mjs')
if (!/return readRepoText\(file, encoding\)/.test(ctx)) fail('probe-context hands probes a raw readFileSync')
const lanes = read('scripts/lib/probe-lanes.mjs')
if (!/readRepoText\(args\[0\]\)/.test(lanes) || /readFileSync\(args\[0\]/.test(lanes)) fail('probe-lanes reads the probe script without the repo check')
const dead = read('scripts/maintenance/dead-exports.mjs')
if (/readFileSync\(f,/.test(dead) || !/readRepoText\(f\)/.test(dead)) fail('dead-exports reads files without the repo check')

let refused = false
try { repoPath(tmpdir()) } catch (e) { refused = e.code === 'EOUTSIDE' }
if (!refused) fail('repoPath did not refuse a path outside the repository')
repoPath(new URL('../../package.json', import.meta.url))
console.log('SEC-089: tooling reads stay inside the repository')
