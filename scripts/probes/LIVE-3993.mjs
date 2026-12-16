// LIVE-3993 probe: Feature requests wait on a Triage desk, out of every other view, until answered.
import { existsSync, readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3993: ${m}`); process.exit(1) }
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : fail(`${p} is missing`))
const dir = 'app/(main)/spaces/[slug]/settings/plans'

const store = read('lib/calendar/plans-store.ts')
if (!/const NOT_IN_TRIAGE = 'target_kind\.neq\.feature,accepted_at\.not\.is\.null'/.test(store)) fail('nothing says what is out of Triage')
const list = store.slice(store.indexOf('export async function listSpacePlans('))
if (!/\.or\(NOT_IN_TRIAGE\)/.test(list.slice(0, 900))) fail('the plans list still carries requests that wait in Triage')
if (!/export async function listTriagePlans[(<]/.test(store)) fail('the desk has no reader')
const who = read('lib/calendar/triage.ts')
if (!/return isAdmin \|\| role === 'admin' \|\| role === 'editor'\n/.test(who)) fail('Triage is not held to Admins and Editors')
const actions = read(`${dir}/triage-actions.ts`)
for (const fn of ['fileRequest', 'acceptRequest', 'deferRequest', 'declineRequest', 'restoreRequest']) {
  if (!new RegExp(`export async function ${fn}[(<]`).test(actions)) fail(`${fn} is missing`)
}
if (!/!mayTriage[(<]caps\.role, caps\.isAdmin\)/.test(actions)) fail('the actions do not re-check the seat')
if (!/accepted_at: new Date\(\)\.toISOString\(\), status: 'active', owner_profile_id: owner\.profileId/.test(actions)) fail('Accept does not stamp, activate and hand over in one write')
if (!/accepted_at: new Date\(\)\.toISOString\(\), status: 'deferred'/.test(actions)) fail('Not now does not keep the request as Deferred')
if (!/event: 'plan\.owner'/.test(actions)) fail('the new owner is not told')
const page = read(`${dir}/page.tsx`)
if (!/mayTriage[(<]caps\.role, caps\.isAdmin\)/.test(page) || !/triageTabLabel[(<]waiting\.length\)/.test(page)) fail('Projects has no Triage tab with its count')
const desk = read(`${dir}/triage-desk.tsx`)
if (!/File a request/.test(desk) || !/restoreRequest[(<]slug, declined\.id\)/.test(desk)) fail('the desk cannot file a request or undo a Won\'t do')
console.log('LIVE-3993: requests wait in Triage until answered')
