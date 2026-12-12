#!/usr/bin/env node
// LIVE-3673 (owner 2026-12-12, "simplification pass, top layer"): the Spaces half of /features is organized around
// exactly five jobs, in order (Be found, Gather, Teach and guide, Get paid, Keep in touch), it shows the sellable
// tools that were built but missing (website, Spotlight, bookings, CRM, shop, Vera and more), only selling wears a
// plan chip, and one line under the heading says what the plans add, linked to /pricing.
// Measures the consequence in the page's own data and body: the job titles in order, an entry per missing tool,
// no em dash in the copy, and the chip and plans line as rendered.
import { readFileSync } from 'node:fs'

const bad = []
const data = readFileSync('components/frequency/site/pages/features/features-data.ts', 'utf8')
const page = readFileSync('components/frequency/site/pages/features/frequency-features.tsx', 'utf8')

const at = data.indexOf('export const SPACES')
const tail = data.indexOf('/** How many features a half carries', at)
if (at < 0 || tail < 0) bad.push('features-data.ts has no SPACES half')
const spaces = data.slice(at, tail)
const titles = [...spaces.matchAll(/^\s{6}title: '([^']+)'/gm)].map((m) => m[1])
const want = ['Be found', 'Gather', 'Teach and guide', 'Get paid', 'Keep in touch']
// The five jobs come first, in order. One size band may follow them: Grow together, the Collective and Network
// room (more groups, same tools), which is a size, never a job (LIVE-992 keeps it on the page).
const jobs = titles[5] === 'Grow together' && titles.length === 6 ? titles.slice(0, 5) : titles
if (JSON.stringify(jobs) !== JSON.stringify(want)) bad.push(`Spaces jobs are ${JSON.stringify(titles)}, not ${JSON.stringify(want)}`)

const job = (title) => {
  const i = spaces.indexOf(`title: '${title}'`)
  const j = spaces.indexOf("      title: '", i + 1)
  return i < 0 ? '' : spaces.slice(i, j < 0 ? undefined : j)
}
for (const [title, name] of [
  ['Be found', /name: 'Website and themes'/],
  ['Be found', /name: 'Spotlight'/],
  ['Be found', /name: 'Short links and QR codes'/],
  ['Be found', /name: 'Custom domain'/],
  ['Gather', /name: 'Calendar'/],
  ['Teach and guide', /name: 'Journeys'/],
  ['Teach and guide', /name: 'Practices'/],
  ['Teach and guide', /name: 'Courses'/],
  ['Get paid', /name: 'Bookings'/],
  ['Get paid', /name: 'Shop'/],
  ['Get paid', /name: 'Donations'/],
  ['Keep in touch', /name: '[^']*CRM'/],
  ['Keep in touch', /name: 'Automations'/],
  ['Keep in touch', /name: 'Conversations'/],
  ['Keep in touch', /name: 'Vera'/],
]) if (!name.test(job(title))) bad.push(`${title} has no ${name.source.replace("name: '", '').replace(/'$/, '')} entry`)

// Card selling is Business; tips and donations are not.
for (const id of ['f-tickets', 'f-memberships', 'f-bookings', 'f-shop'])
  if (!new RegExp(`id: '${id}'[^\\n]*tier: 'Business'`).test(data)) bad.push(`${id} is not marked Business`)
for (const id of ['f-tips', 'f-donations'])
  if (new RegExp(`id: '${id}'[^\\n]*tier: 'Business'`).test(data)) bad.push(`${id} is marked Business`)
// Inside the five jobs only selling earns a chip (Business): every paid plan has every tool. Collective and Network
// chips live only in the Grow together size band.
const fiveJobs = spaces.slice(0, spaces.indexOf("title: 'Grow together'") < 0 ? undefined : spaces.indexOf("title: 'Grow together'"))
if (/tier: '(Collective|Network)'/.test(fiveJobs)) bad.push('a feature inside the five jobs carries a Collective or Network chip')
if (!/f\.tier !== 'Crew'/.test(page)) bad.push('the page still draws a Crew chip')
// The plans line, plain, linked to /pricing, with no number in it.
const note = /note: '([^']+)'/.exec(spaces)?.[1] ?? ''
if (!/every tool/i.test(note) || !/Crew/.test(note) || !/Business adds selling/.test(note)) bad.push(`the Spaces plans line does not say every plan has every tool: "${note}"`)
if (/\d/.test(note)) bad.push('the Spaces plans line states a number')
if (!/\{half\.note\} <Link href=\{SITE\.pricing\}>/.test(page)) bad.push('the plans line does not link to /pricing')

if (/—/.test(data)) bad.push('features-data.ts has an em dash')
if (/\$\d|\d+\s?%/.test(data)) bad.push('features-data.ts types a price or a percentage')

if (bad.length) {
  console.error(`LIVE-3673 FAIL:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3673 ok: /features Spaces half is five jobs in order, shows the missing sellable tools, and chips only selling.')
