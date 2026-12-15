// LIVE-3890: claiming a Space also claims the found events we listed in it.
// Fails on main: claimSpace transfers the Space only, so its listed events stay hostless.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/spaces/claim.ts', 'utf8')
const fails = []
const body = src.slice(src.indexOf('export async function claimSpace('))
if (!/claimSpaceListedEvents\(spaceId, profileId, nowIso\)/.test(body)) fails.push('claimSpace does not hand the Space\'s listed events to the claimer')
const helper = src.slice(src.indexOf('export async function claimSpaceListedEvents('), src.indexOf('export async function claimSpace('))
for (const [re, why] of [
  [/from\('events'\)/, 'helper does not write events'],
  [/host_id: profileId, claimed_at: claimedAtIso/, 'helper does not set host_id + claimed_at'],
  [/\.eq\('host_space_id', spaceId\)/, 'helper is not scoped to the claimed Space'],
  [/\.not\('claim_token', 'is', null\)/, 'helper is not limited to listed (claimable) events'],
  [/\.is\('host_id', null\)/, 'helper can overwrite a hosted event'],
  [/\.is\('claimed_at', null\)/, 'helper can re-claim a claimed event'],
  [/\.is\('removed_at', null\)/, 'helper can claim a removed event'],
]) if (!re.test(helper)) fails.push(why)
if (fails.length) { console.error('LIVE-3890 FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('LIVE-3890 ok')
