// LIVE-3715: taking someone off the Team is deliberate, confirmed, and keeps a pending teammate's details.
// Consequence measured, from the tree:
//   1. the remove form needs a required confirm tick and sits outside the Edit position panel;
//   2. the server action refuses without confirm=yes;
//   3. removing a pending teammate keeps their team block under team_removed, and re-adding restores it.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const page = read('app/(main)/admin/team/page.tsx')
const edit = page.slice(page.indexOf('Edit position</summary>'), page.indexOf('</details>', page.indexOf('Edit position</summary>')))
if (edit.includes('removeTeamMemberAction')) fail.push('remove still sits inside the edit panel')
if (!/<Checkbox name="confirm" value="yes" required/.test(page)) fail.push('remove has no required confirm')
if (!/confirm: z\.literal\('yes'\)/.test(read('app/(main)/admin/team/actions.ts'))) fail.push('server does not require confirm')
const store = read('lib/team/team.ts')
if (!/meta\.team_removed = meta\.team/.test(store) || !/prior\.team_removed/.test(store)) fail.push('pending removal loses details')
if (fail.length) {
  console.error(`LIVE-3715: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: taking someone off the Team is confirmed and keeps pending details')
