#!/usr/bin/env node
// LIVE-4433: the theme kits' sample emails (the email catalog, and the Network pictures on /themes) name upcoming dates, never a fixed
// November or December that reads as stale. The catalog's dated sample lists and the Network render read sampleDates().
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

const fail = (m) => {
  console.error(`LIVE-4433 FAIL: ${m}`)
  process.exit(1)
}
const MONTH_LEAD = /lead: '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}'/
for (const f of ['lib/email-samples/catalog.ts', 'scripts/render/network-kit-shots.render.tsx']) {
  const src = readFileSync(f, 'utf8')
  if (MONTH_LEAD.test(src)) fail(`${f} names a fixed sample date; use sampleDates() from lib/spotlight/sample-dates.ts`)
  if (!src.includes('sampleDates(')) fail(`${f} does not read sampleDates()`)
}
const OLD = new Set(['b56485720799d94d','9ffaf0abd50c4e76','a168c743010f3cfc','8acd7adf91ab7bc5','7874792a25a48497','eac5a5c990ed0c72','4a44ca73756ddc14','77ed7cdb54701d43','042133e26e09d451','8b97cedd7de5eeae','9996a6fa79635cad','e93de245e8d52c93','d2c17a196491233c','cca67c4bff8b3a38','1bacd5ddd608d0e2','5ddcc488573122b1','529f03fce4413284','bc2afaade4509437','d27e9077ef289585','d6bff7be7104db26','ce388b0515f72428'])
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 16)
const pics = [
  ...readdirSync('public/themes/network-kit/shots').filter((n) => n.endsWith('-email.jpg')).map((n) => `public/themes/network-kit/shots/${n}`),
  ...readdirSync('public/themes-index/s/themes/network-kit/shots').filter((n) => n.includes('-email.')).map((n) => `public/themes-index/s/themes/network-kit/shots/${n}`),
]
for (const p of pics) if (OLD.has(hash(p))) fail(`${p} still shows the November dates`)
console.log(`LIVE-4433 PASS: sample emails roll their dates; ${pics.length} Network email pictures re-rendered`)
