// LIVE-3720: Team work counts leave Deals out, and the reading reads plainly.
// Consequence measured, from the tree:
//   1. the Team board keeps sales Deals (client projects) and their to-dos out of projects and to-dos, counted apart;
//   2. each deep-read line leads with a plain label and keeps the placement as a small source, with no repeated
//      decision line or Throat line under Communication, and long sections fold under "more";
//   3. match lines drop bare channel-number lists and every score says "of 100".
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const core = read('lib/team/team-core.ts')
if (!/p\.kind !== DEAL_KIND/.test(core) || !/!t\.onDeal/.test(core) || !/deals: \{/.test(core)) fail.push('board still counts Deals as Team work')
if (!/target_kind\.neq\.\$\{DEAL_KIND\}/.test(read('lib/team/team.ts'))) fail.push('loader still reads every Deal as a project')
const depth = read('lib/team/team-depth.ts')
if (/push\(strengths, `Channel/.test(depth) || /push\(talk, 'Best way to ask', hd \? `\$\{DECIDE/.test(depth)) fail.push('deep read still leads with jargon or repeats the decision line')
if (!/ASK_BY_TYPE/.test(depth) || !/lead: 4/.test(depth)) fail.push('deep read lacks its own ask line or the strongest-first fold')
if (!/<details/.test(read('components/team/deep-read.tsx'))) fail.push('long sections do not fold')
if (!/export function plainLine/.test(core) || !/plainLine\(m\.headline\)/.test(core)) fail.push('match lines keep channel-number lists')
for (const p of ['app/(main)/admin/team/page.tsx', 'app/(main)/admin/team/person/[id]/page.tsx', 'app/(main)/admin/team/match/[a]/[b]/page.tsx']) {
  const s = read(p)
  if (/Math\.round\([a-z.]*score \* 100\)/.test(s) || !/of 100/.test(s)) fail.push(`${p} shows a score with no scale`)
}
if (fail.length) {
  console.error(`LIVE-3720: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: Team counts leave Deals out and the reading reads plainly')
