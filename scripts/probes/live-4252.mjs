// LIVE-4252: the old Network and Temple themes are merged into their kits (owner card 2026-12-16 22:03Z "Merge both, Group
// takes Network"). Production moved The Group's Spaces to `network-kit` and Royal Temple to `temple-kit`; the code offers the
// old two to no Space, so nobody can pick them again.
import { readFileSync } from 'node:fs'

const src = readFileSync('lib/theme/site-style.ts', 'utf8')
const fails = []
const block = src.match(/PRIVATE_THEME_SITES[^=]*=\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''
if (!/\n\s*network: \[\],/.test(block)) fails.push('the old Network is still offered to a Space')
if (!/\n\s*temple: \[\],/.test(block)) fails.push('the old Temple is still offered to a Space')
if (fails.length) {
  console.error('LIVE-4252 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4252: the old Network and Temple are merged into their kits')
