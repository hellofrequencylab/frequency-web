// LIVE-4051 probe: each onboarding track shows in Projects as one to-do that mirrors its Journey. Ticking or
// unticking a lesson in a team onboarding Journey updates the to-do's "3 of 10" and ticks it when the track is
// done, and nothing in that path can reopen a ticked to-do.
import { readFileSync, existsSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4051: ${m}`); process.exit(1) }
for (const f of ['lib/team/onboarding/project-todos-core.ts', 'lib/team/onboarding/project-todos.ts']) if (!existsSync(f)) fail(`${f} is missing`)
const core = readFileSync('lib/team/onboarding/project-todos-core.ts', 'utf8')
if (!/export function trackTodoPatch\(/.test(core)) fail('no rule for how a track to-do follows its Journey')
if (!/track\.state === 'done' && todo\.status !== 'done'\) patch\.status = 'done'/.test(core)) fail('a finished track does not tick its to-do')
if (/status\s*[:=]\s*'open'/.test(core)) fail('the track to-do rule can reopen a to-do')
const sync = readFileSync('lib/team/onboarding/project-todos.ts', 'utf8')
if (/'open'|'doing'/.test(sync)) fail('the sync can write a to-do back to open')
const action = readFileSync('app/(main)/journeys/[slug]/learn/actions.ts', 'utf8')
const calls = action.match(/TEAM_ONBOARDING_CATEGORY\) await syncTrackTodos\(caller\.id\)/g)?.length ?? 0
if (calls < 2) fail('ticking and unticking a lesson do not both bring the track to-do in line')
console.log('LIVE-4051: onboarding tracks mirror into Projects as one to-do each')
