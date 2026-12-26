// LIVE-4851 (ADR-2041): Channels, Programs, Circles and Chapters are explained one simple way.
// Consequence held: the canon, the /channels intro, both Circle explainers and the two help articles
// say Circles are the hub, Channels are online topics, Programs are ready-made formats, and Chapter
// never names the Network plan's member Spaces.
// Run: node scripts/probes/LIVE-4851.mjs
import fs from 'node:fs'

const read = (p) => fs.readFileSync(p, 'utf8')
const bad = []
const naming = read('docs/NAMING.md')
if (!/Circles are the hub; *\n? *everything else is something a Circle picks up/.test(naming)) bad.push('NAMING.md has no one-line model')
if (!/\*\*Chapter\*\* = a BADGE/.test(naming)) bad.push('NAMING.md does not define Chapter as a badge')
if (!/member Spaces are \*\*Locations\*\*/.test(naming)) bad.push('NAMING.md does not name Network member Spaces Locations')

const channels = read('app/(main)/channels/page.tsx')
if (/The four Pillars \(Mind, Body, Spirit, and Expression\) are how Frequency is organized/.test(channels)) bad.push('/channels still opens on the four Pillars')
if (!/Channels are the topics you follow online/.test(channels)) bad.push('/channels intro does not say Channels are online topics')

for (const p of ['components/frequency/members/circles/circles-body.tsx', 'components/frequency/site/pages/discover/circles.tsx']) {
  if (!/Add a plan when you want one\./.test(read(p))) bad.push(`${p} does not say what a Circle can pick up`)
}
const helpCh = read('content/help/groups/channels.md')
if (!/find your people in a Circle, follow the topics you care about in Channels/.test(helpCh)) bad.push('Channels help has no one-line model')
const helpPr = read('content/help/groups/programs-and-chapters.md')
if (!/A \*\*Program\*\* is a ready-made format your Circle can run/.test(helpPr)) bad.push('Programs help does not call a Program a ready-made format')

if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4851: one explanation of Circles, Channels, Programs and Chapters')
