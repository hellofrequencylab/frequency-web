// LIVE-3722: a teammate's profile carries their contact details, work stats and a chart-based support guide.
// Consequence measured, from the tree:
//   1. the profile shows how to reach them (email, phone, city, their local time, birthday) and never birth
//      time or place;
//   2. it shows their work at a glance, including to-dos done in the last 30 days, with Deals kept apart;
//   3. it shows six "how to support them" guides from their chart, each saying where it comes from, and each
//      teammate match says what clicks and what to watch.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const page = read('app/(main)/admin/team/person/[id]/page.tsx')
for (const k of ['Email', 'Phone', 'Their time', 'Birthday']) if (!page.includes(`label: '${k}'`)) fail.push(`profile lacks ${k}`)
if (/birth_?time|birthPlace|birth_data\.(time|place)/i.test(page)) fail.push('profile reads birth time or place')
if (!/doneLast30/.test(page) || !/label="Deals"/.test(page)) fail.push('profile lacks 30-day work or keeps Deals in counts')
if (!/supportGuide\(/.test(page) || !/s\.from\.join/.test(page)) fail.push('profile lacks the support guide or its sources')
if (!/Clicks: /.test(page) || !/Watch: /.test(page)) fail.push('team matches do not say what clicks and what to watch')
const support = read('lib/team/support.ts')
for (const k of ["'ask'", "'feedback'", "'thanks'", "'energy'", "'growth'", "'watch'"]) if (!support.includes(`key: ${k}`)) fail.push(`support guide lacks ${k}`)
if (!/export async function loadTeamDetails/.test(read('lib/team/team.ts'))) fail.push('no details loader')
if (fail.length) {
  console.error(`LIVE-3722: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: teammate profiles carry contact, work stats and a support guide')
