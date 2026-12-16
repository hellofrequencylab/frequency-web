// LIVE-4190: the Team reads as an operational map (owner 2026-12-16: "Operations up front ... with Crew and
// Collaborators after"; "Change Volunteers to Crew"). Consequence measured, from the tree:
//   1. the groups are Operations, Crew, Collaborators, in that order; no Staff or Volunteers group is left;
//   2. old stored keys (staff, volunteer) still read as Operations and Crew, so no teammate falls to Collaborator;
//   3. the board draws one band per group in that order, and Add someone defaults to Operations;
//   4. the Crew, not volunteers, gets the hosting onboarding layer.
import { readFileSync } from 'node:fs'

const fail = []
const core = readFileSync('lib/team/team-core.ts', 'utf8')
const page = readFileSync('app/(main)/admin/team/page.tsx', 'utf8')
const contract = readFileSync('lib/team/onboarding/contract.ts', 'utf8')

const groups = core.match(/export const TEAM_GROUPS = \[([\s\S]*?)\] as const/)?.[1] ?? ''
const keys = [...groups.matchAll(/key: '([a-z]+)'/g)].map((m) => m[1])
if (keys.join(',') !== 'operations,crew,collaborator') fail.push(`groups are ${keys.join(',') || 'missing'}, not operations,crew,collaborator`)
if (/label: '(Staff|Volunteers)'/.test(groups)) fail.push('a Staff or Volunteers group label is still on the board')
if (!/staff: 'operations', volunteer: 'crew'/.test(core)) fail.push('old staff/volunteer keys no longer read as Operations/Crew')
if (!/TEAM_GROUPS\.filter\(\(g\) => (!active \|\| g\.key === active|shown\.includes\(g\.key\))\)\.map/.test(page)) fail.push('the board does not draw one band per group')
if (!/name="group" defaultValue="operations"/.test(page)) fail.push('Add someone does not default to Operations')
if (/'staff'|'volunteer'/.test(page.replace(/sp\.group === '(staff|volunteer)'/g, ''))) fail.push('the page still compares against the old keys')
if (!/groups: \['crew'\]/.test(contract)) fail.push('the hosting layer is not opened by Crew')

if (fail.length) {
  console.error(`LIVE-4190 FAIL\n- ${fail.join('\n- ')}`)
  process.exit(1)
}
console.log('ok: Team groups are Operations, Crew, Collaborators, in that order, with old keys carried over')
