// LIVE-4852: the role-gated /build library explains the 2026-12-26 Circles model (ADR-2041). Circles are the
// hub; a Channel is a topic; a Program is a ready-made plan a Circle runs; Chapter is a badge every published
// Circle running a Program wears on its own, never a kind of group; Network member Spaces are Locations.
// This probe holds the consequence on the pages a partner reads: the words they see, not a flag.
// Run: node scripts/probes/LIVE-4852.mjs
import fs from 'node:fs'
import path from 'node:path'

const bad = []
const read = (p) => fs.readFileSync(p, 'utf8')
const how = read('app/(brief)/build/how/brief-html.ts')
if (!how.includes('Chapter is a badge, not a kind of group')) bad.push('/build/how no longer says Chapter is a badge')
if (!/Every published Circle that runs a Program is that Program&#x27;s Chapter|Every published Circle that runs a Program is that Program's Chapter/.test(how)) bad.push('/build/how no longer says every published Circle running a Program is its Chapter')
if (how.includes('a set course with a start and an end')) bad.push('/build/how still defines a Program as a set course')
if (how.includes('Every practice sits under one of four pillars')) bad.push('/build/how still leads with the pillars')
if (!how.includes('Find your people in a Circle. Follow the topics you care about in Channels.')) bad.push('/build/how lost the public one-liner')
if (how.includes('The Quest is one Program')) bad.push('/build/how still calls the network-wide Quest a Program')
for (const p of ['Mindless', 'MoFlow', 'Meld', 'Wildheart', 'Hearts on Fire', 'Celestial Table'])
  if (!how.includes(`<b>${p}</b>`)) bad.push(`/build/how no longer lists the house Program ${p}`)
const jd = read('app/(brief)/build/governance/coo/job-description/jd-html.ts')
if (/\bHearth,/.test(jd) || !/Wildheart, Hearts on Fire/.test(jd)) bad.push('the COO job description lists the old house Programs')
if (read('app/(brief)/build/vision/vision-data.ts').includes('Seasonal Journeys to run together')) bad.push('/build/vision still says a Circle runs seasonal Journeys')

// No /build page describes Chapters as a structure of their own, or calls a Network plan's member Spaces chapters.
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])
for (const f of walk('app/(brief)/build').filter((f) => /\.(ts|tsx|txt)$/.test(f) && !/\.test\./.test(f))) {
  const s = read(f)
  if (/Network[^.<]{0,80}\bchapters?\b|\bchapters?\b[^.<]{0,40}member Spaces?/i.test(s)) bad.push(`${f} calls Network member Spaces chapters`)
  if (/Start a Chapter|Find a Chapter|Chapters? (are|is) (a )?(sub-?groups?|local groups?)/i.test(s)) bad.push(`${f} describes Chapters as a kind of group`)
}
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4852: the /build pages explain Circles, Channels, Programs and the Chapter badge')
