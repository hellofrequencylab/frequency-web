// LIVE-3711: the full work reading on the team profile, and Team pairs on the one work matcher.
// Consequence measured, from the tree:
//   1. the profile reads the stored birth sky through workReading and personalityReading;
//   2. /team prefers the sky reading and falls back to the date-only chart;
//   3. teamChemistry calls personalityMatch when both people have a sky (no second matcher), and reads
//      birth_sky only for members who opted into astrology;
//   4. /admin/team shows the Work match grid and Human Design.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const core = read('lib/team/profile-core.ts')
if (!/export function skyChartReading/.test(core) || !/workReading\(sky, birthDate\)/.test(core) || !/personalityReading\(sky, birthDate\)/.test(core)) fail.push('profile does not read the birth sky')
if (!/skyChartReading\(prefs\.birthSky[\s\S]{0,80}\?\? dateChartReading/.test(read('app/(main)/team/page.tsx'))) fail.push('/team does not prefer the sky reading')
const team = read('lib/team/team-core.ts')
if (!/personalityMatch\(/.test(team)) fail.push('team chemistry does not use personalityMatch')
const store = read('lib/team/team.ts')
if (!/birth_sky'\)\.eq\('astrology_opt_in', true\)/.test(store)) fail.push('birth_sky read without opt-in')
const admin = read('app/(main)/admin/team/page.tsx')
if (!/title="Work match"/.test(admin) || !/Human Design: \{c\.humanDesign\}/.test(admin)) fail.push('/admin/team lacks Work match or Human Design')
if (fail.length) {
  console.error(`LIVE-3711: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: team profiles read the full birth sky; Team pairs use personalityMatch')
