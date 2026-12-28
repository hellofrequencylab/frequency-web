#!/usr/bin/env node
// SEC-053: the Aikido dependency findings with a same-major fix are gone from both lockfiles (owner 2026-12-28:
// "fix all these issues"). Consequence measured on what installs: no package version that Aikido / the npm
// advisory feed lists as vulnerable is resolved in pnpm-lock.yaml or mobile/pnpm-lock.yaml.
import { readFileSync } from 'node:fs'
const versions = (file, name) => {
  const lock = readFileSync(file, 'utf8')
  const esc = name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
  return [...new Set([...lock.matchAll(new RegExp(`^  '?${esc}@(\\d+\\.\\d+\\.\\d+)`, 'gm'))].map((m) => m[1]))]
}
const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0 }
// [lockfile, package, major line, first fixed version on that line]
const RULES = [
  ['pnpm-lock.yaml', 'vite', 8, '8.1.7'],
  ['pnpm-lock.yaml', 'minimatch', 11, '11.0.23'],
  ['pnpm-lock.yaml', 'glob', 14, '14.0.9'],
  ['pnpm-lock.yaml', '@isaacs/nonrecursive-glob-match', 1, '1.1.11'],
  ['pnpm-lock.yaml', 'parse5', 8, '8.1.1'],
  ['mobile/pnpm-lock.yaml', 'cross-spawn', 7, '7.1.1'],
  ['mobile/pnpm-lock.yaml', 'brace-expansion', 5, '5.0.13'],
  ['mobile/pnpm-lock.yaml', 'brace-expansion', 1, '1.1.22'],
  ['mobile/pnpm-lock.yaml', 'node-forge', 1, '1.4.6'],
  ['mobile/pnpm-lock.yaml', 'js-yaml', 4, '4.3.3'],
  ['mobile/pnpm-lock.yaml', 'ws', 8, '8.23.0'],
  ['mobile/pnpm-lock.yaml', 'ws', 7, '7.5.14'],
  ['mobile/pnpm-lock.yaml', 'ua-parser-js', 0, '0.7.42'],
]
const fail = []
for (const [file, name, major, fixed] of RULES) {
  const found = versions(file, name)
  if (!found.length) continue
  for (const v of found) if (Number(v.split('.')[0]) === major && cmp(v, fixed) < 0) fail.push(`${file}: ${name}@${v} is below the fixed ${fixed}`)
}
if (fail.length) { console.error('SEC-053 FAIL\n- ' + fail.join('\n- ')); process.exit(1) }
console.log('SEC-053 ok')
