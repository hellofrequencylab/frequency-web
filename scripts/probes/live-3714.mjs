// LIVE-3714: deep reads for each teammate and each pair.
// Consequence measured, from the tree:
//   1. lib/team/team-depth.ts reads the five person sections and the pair sections, and never Venus or Mars;
//   2. /admin/team/person/<id> exists, admin only, noindexed, with the deep read and team compatibility;
//   3. team cards link to it and the pair page shows Working together.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const depth = read('lib/team/team-depth.ts')
for (const t of ["'Working style'", "'Strengths'", "'Edges to watch'", "'Communication'", "'Where they thrive'", "'How you talk'", "'How you decide'", "'Your working agreement'"]) {
  if (!depth.includes(t)) fail.push(`team-depth lacks ${t}`)
}
if (/personality\.(venus|mars)|design\.(venus|mars)/.test(depth)) fail.push('team-depth reads Venus or Mars')
const person = read('app/(main)/admin/team/person/[id]/page.tsx')
if (!/requireAdmin\('admin'\)/.test(person) || !/index: false/.test(person) || !/deepReading\(/.test(person) || !/Compatibility with the team/.test(person)) fail.push('person page is not the admin deep read')
if (!/teamPersonHref\(c\.id\)/.test(read('app/(main)/admin/team/page.tsx'))) fail.push('team cards do not link to the deep read')
if (!/deepPairReading\(/.test(read('app/(main)/admin/team/match/[a]/[b]/page.tsx'))) fail.push('pair page lacks Working together')
if (fail.length) {
  console.error(`LIVE-3714: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: deep reads for each teammate and each pair')
