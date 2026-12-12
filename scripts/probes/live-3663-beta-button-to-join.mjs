// LIVE-3663: a button that says "Join the Creator Beta" opens the regular beta sign-up (/join), not the Space builder
// (owner 2026-12-12: "I don't want people going to start a space from join creator beta. just the regular beta").
// Fails on the tree before: all three home host buttons that named the Creator Beta linked to /create-a-space.
import { readFileSync } from 'node:fs'

const home = readFileSync('components/frequency/site/pages/home/frequency-home.tsx', 'utf8')
const fails = []

if (!/function hostsBetaHref\(\): string \{\s*return opensInHostsBeta\(new Date\(\)\) \? SITE\.join : SITE\.createSpace/.test(home))
  fails.push('home: no beta-aware host link that opens /join while the button names the beta')
const uses = home.match(/href=\{hostHref\}/g) ?? []
if (uses.length < 3) fails.push(`home: only ${uses.length} of the 3 host buttons use the beta-aware link`)
if (/href=\{SITE\.createSpace\}>\s*\{hostCta\}/.test(home) || /href=\{SITE\.createSpace\}>[\s\S]{0,400}?\{hostCta\} →/.test(home))
  fails.push('home: a button showing the beta label still opens the Space builder')

if (fails.length) {
  console.error('LIVE-3663 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3663 ok: the Join the Creator Beta buttons open /join')
