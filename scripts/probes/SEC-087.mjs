// SEC-087: the mobile app's lockfile must not resolve node-forge below 1.6.0 (GHSA-77vm-jqgc-x9wh,
// GHSA-pfg3-2pqj-6j84, GHSA-v3vf-h8hh-9hjq). Reads the lockfile itself, so a later install that drops
// the override and pulls an older copy back in fails here.
import { readFileSync } from 'node:fs'

const lock = readFileSync(new URL('../../mobile/pnpm-lock.yaml', import.meta.url), 'utf8')
const versions = [...lock.matchAll(/^\s*node-forge@(\d+)\.(\d+)\.(\d+):/gm)].map((m) => m.slice(1, 4).map(Number))
if (versions.length === 0) {
  console.error('SEC-087: no node-forge entry found in mobile/pnpm-lock.yaml')
  process.exit(1)
}
const old = versions.filter(([a, b]) => a < 1 || (a === 1 && b < 6))
if (old.length) {
  console.error(`SEC-087: mobile resolves node-forge ${old.map((v) => v.join('.')).join(', ')} (needs >= 1.6.0)`)
  process.exit(1)
}
console.log(`SEC-087: mobile node-forge ${versions.map((v) => v.join('.')).join(', ')} (>= 1.6.0)`)
