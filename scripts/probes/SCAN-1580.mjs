#!/usr/bin/env node
// SCAN-1580 (owner 2026-12-09): Circles sort Community, then House, then local Spaces, on /circles and
// on /discover/circles. House program Circles (Mindless, Meld, MoFlow, Wildheart, Hearts on Fire) sort
// as House even though Spaces on paid plans own them, and the public list groups the same way.
import { readFileSync } from 'node:fs'

const r = (p) => readFileSync(p, 'utf8')
const bad = []
const kind = r('lib/circles/kind.ts')
for (const s of ['mindless', 'moflow', 'heart-on-fire', 'wildheart']) {
  if (!new RegExp(`HOUSE_PROGRAM_SPACE_SLUGS[^\\n]*'${s}'`).test(kind)) bad.push(`${s} is not a house program Space`)
}
if (!/'meld-royal-temple'/.test(kind)) bad.push('the Meld cowork Circle is not named House')
if (/\['meld',/.test(kind)) bad.push('the dead meld slug is back')
if (!/spaceSlug: c\.space\?\.slug/.test(r('lib/circles/index-data.ts'))) bad.push('/circles cards do not pass the owning Space')
const body = r('components/frequency/members/circles/circles-body.tsx')
const pos = (id) => body.indexOf(`<Shelf id="${id}"`)
if (!(pos('community') < pos('frequency') && pos('frequency') < pos('business'))) bad.push('/circles is not Community, House, Space')
if (!body.includes('title="House Circles"')) bad.push('no House Circles shelf')
const pub = r('components/frequency/site/pages/discover/circles.tsx')
const order = ["kind: 'community'", "kind: 'frequency'", "kind: 'business'"].map((k) => pub.indexOf(k))
if (order.some((i) => i < 0) || !(order[0] < order[1] && order[1] < order[2])) bad.push('/discover/circles is not grouped Community, House, Space')
if (!/getPublicCircleKinds\(/.test(r('app/discover/circles/page.tsx'))) bad.push('/discover/circles reads no kinds')
if (bad.length) {
  console.error('SCAN-1580: ' + bad.join('; '))
  process.exit(1)
}
console.log('SCAN-1580: ok')
