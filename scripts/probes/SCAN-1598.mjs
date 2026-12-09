#!/usr/bin/env node
// SCAN-1598: no known-vulnerable cross-spawn or terser in the lockfile (critical + high ReDoS/command advisories
// on cross-spawn <7.1.1 via eslint, moderate on terser <5.51.3 via vite; pnpm audit 2026-12-09).
import { readFileSync } from 'node:fs'
const lock = readFileSync('pnpm-lock.yaml', 'utf8')
const bad = []
const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0 }
for (const [name, min] of [['cross-spawn', '7.1.1'], ['terser', '5.51.3']]) {
  for (const m of lock.matchAll(new RegExp(`^  ${name}@(\\d+\\.\\d+\\.\\d+):`, 'gm'))) {
    if (m[1].startsWith(min.split('.')[0] + '.') && cmp(m[1], min) < 0) bad.push(`${name}@${m[1]} < ${min}`)
  }
}
if (bad.length) { console.error('SCAN-1598: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1598: ok')
