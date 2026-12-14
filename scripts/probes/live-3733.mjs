// LIVE-3733: Team is its own row in the admin console's main menu, after Projects and before the worlds.
// Consequence measured, from the tree: PLATFORM_PLACES lists Team right after Projects, Projects no longer
// carries Team as a child, and the rail test pins Today, Overview, Calendar, Projects, Team, Community.
import { readFileSync } from 'node:fs'

const fail = []
const src = readFileSync('components/frequency/admin/admin-console.tsx', 'utf8')
const places = src.slice(src.indexOf('export const PLATFORM_PLACES'), src.indexOf(']', src.indexOf("key: 'team'")) + 1)
const keys = [...places.matchAll(/\{ key: '([a-z-]+)', label/g)].map((m) => m[1]).filter((k) => k !== 'team-onboarding')
if (keys.join(',') !== 'today,calendar,plans,team') fail.push(`places read ${keys.join(',')}`)
if (/key: 'plans'[^\n]*children/.test(src)) fail.push('Projects still nests Team')
if (!/'Projects', 'Team', 'Community'/.test(readFileSync('components/frequency/admin/nav-model.test.ts', 'utf8'))) fail.push('rail order not pinned')
if (fail.length) {
  console.error(`LIVE-3733: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: Team is a main menu row after Projects')
