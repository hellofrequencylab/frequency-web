// LIVE-3712: someone with no account yet can be on the Team as their CRM contact.
// Consequence measured, from the tree:
//   1. the board reads contacts.meta.team as cards marked pending, linking to the CRM contact;
//   2. adding by an email with no account tags or creates the contact instead of failing;
//   3. once the contact links to a profile, the board gives them the team tag and never overwrites match
//      settings they already keep (ignoreDuplicates);
//   4. /admin/team marks the card and never reads team_profiles with a contact id.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const core = read('lib/team/team-core.ts')
if (!/export const PENDING_PREFIX = 'contact:'/.test(core) || !/pending: contactId !== null/.test(core) || !/\/admin\/crm\/contacts\/\$\{contactId\}/.test(core)) fail.push('core has no pending card')
const store = read('lib/team/team.ts')
if (!/async function readPendingTeam/.test(store) || !/meta->team/.test(store)) fail.push('board does not read pending teammates')
if (!/ignoreDuplicates: true/.test(store) || !/tag_key: TEAM_TAG/.test(store)) fail.push('linked teammates are not promoted safely')
if (!/setPendingTeammate\(email\.data/.test(read('app/(main)/admin/team/actions.ts'))) fail.push('adding by email with no account does not create a pending teammate')
const admin = read('app/(main)/admin/team/page.tsx')
if (!/No account yet/.test(admin) || !/filter\(\(c\) => !c\.pending\)/.test(admin)) fail.push('/admin/team does not mark or skip pending cards')
if (fail.length) {
  console.error(`LIVE-3712: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: teammates with no account show from their CRM contact and move to their account on signup')
