// LIVE-3731: teammates can open each other, and /team has a way in.
// Consequence measured, from the tree:
//   1. /team/people/<id> exists, lets only people on the Team in, and shows support, charts and the pair with you;
//   2. it shows the birthday without the year and never shows work stats or notes;
//   3. /team lists your teammates, linking to their page;
//   4. the account menu carries a Team profile row to /team.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const view = read('app/(main)/team/people/[id]/page.tsx')
if (!/isOnTeam\(viewer\)/.test(view)) fail.push('teammate view is not gated to the Team')
if (!/supportGuide\(/.test(view) || !/<BirthWheel/.test(view) || !/<Bodygraph/.test(view)) fail.push('teammate view lacks support or charts')
if (!/You and \{first\}/.test(view)) fail.push('teammate view lacks the pair with you')
if (!/birthdayLine\([^)]*, false\)/.test(view)) fail.push('birthday may show the year')
if (/readTeamNotes|StatCard|todos\./.test(view)) fail.push('teammate view shows notes or work stats')
const team = read('app/(main)/team/page.tsx')
if (!/Your teammates/.test(team) || !/\/team\/people\//.test(team)) fail.push('/team does not list teammates')
if (!/href: '\/team'/.test(read('lib/nav/registry.ts'))) fail.push('no menu row to /team')
if (fail.length) {
  console.error(`LIVE-3731: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: teammates see each other and /team has a way in')
