#!/usr/bin/env node
// LIVE-3432. Consequence: a visitor who presses Join on a specific Circle, Space or event finishes sign-up
// back on that thing (the join door carries `next`), and a member redeeming a Circle invite goes to that Circle.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const bad = []
if (!/export function betaJoinHrefFor\(path: string\)/.test(read('lib/site.ts'))) bad.push('lib/site.ts has no betaJoinHrefFor')
const uses = {
  'components/frequency/site/pages/discover/circles.tsx': /betaJoinHrefFor\(`\/circles\//,
  'app/(public)/spaces/[slug]/page.tsx': /betaJoinHrefFor\(`\/spaces\//,
  'app/(main)/spaces/[slug]/(profile)/layout.tsx': /joinHref=\{betaJoinHrefFor\(base\)\}/,
  'app/(public)/events/[slug]/page.tsx': /joinHref=\{betaJoinHrefFor\(`\/events\//,
}
for (const [p, re] of Object.entries(uses)) if (!re.test(read(p))) bad.push(`${p} still sends Join to a bare /join`)
if (/href="\/circles"/.test(read('app/join/[slug]/page.tsx'))) bad.push('a Circle invite for an existing member still opens the Circles index')
if (bad.length) {
  console.error(`LIVE-3432 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3432 ok: Join on a Circle, Space or event brings the new member back to it')
