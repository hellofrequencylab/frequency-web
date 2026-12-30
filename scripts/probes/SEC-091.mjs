// SEC-091: neither lockfile resolves a glob, minimatch or https-proxy-agent version Aikido flagged
// (GHSA-c239-qjhw-c3qg, GHSA-j45f-28x4-x885, AIKIDO-2026-393851). Reads the lockfiles, so an install
// that drops an override and pulls an older copy back in fails here.
import { readFileSync } from 'node:fs'

const locks = {
  root: readFileSync(new URL('../../pnpm-lock.yaml', import.meta.url), 'utf8'),
  mobile: readFileSync(new URL('../../mobile/pnpm-lock.yaml', import.meta.url), 'utf8'),
}
// Per major line, the first safe version. Majors not listed are not affected.
const floors = {
  glob: { 15: [15, 0, 20] },
  minimatch: { 11: [11, 0, 31] },
  'https-proxy-agent': { 5: [5, 0, 2], 7: [7, 0, 7], 9: [9, 1, 2] },
}
const below = (v, f) => v[0] < f[0] || (v[0] === f[0] && (v[1] < f[1] || (v[1] === f[1] && v[2] < f[2])))
const bad = []
for (const [where, lock] of Object.entries(locks)) {
  for (const [pkg, byMajor] of Object.entries(floors)) {
    const re = new RegExp(`^\\s*${pkg.replace(/-/g, '\\-')}@(\\d+)\\.(\\d+)\\.(\\d+):`, 'gm')
    for (const m of lock.matchAll(re)) {
      const v = m.slice(1, 4).map(Number)
      const f = byMajor[v[0]]
      if (f && below(v, f)) bad.push(`${where} ${pkg}@${v.join('.')}`)
    }
  }
}
if (bad.length) {
  console.error(`SEC-091: flagged versions still resolve: ${[...new Set(bad)].join(', ')}`)
  process.exit(1)
}
console.log('SEC-091: glob, minimatch and https-proxy-agent are on patched versions in both lockfiles')
