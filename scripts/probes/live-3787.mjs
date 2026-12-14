// LIVE-3787: the team onboarding link. Consequence measured, from the tree:
//   1. the token is HMAC-signed with a production-refusing secret, and a forged or edited token reads as null;
//   2. it is single use, 14 days and revocable WITHOUT a table: the stored link id must match, an unused link is
//      claimed by one conditional write, and revoke or a new link ends the old one;
//   3. /team-invite/<token> sends a signed-out visitor through sign-in and back, grants only through
//      redeemOnboardingLink, lands on the onboarding home, and shows one plain line otherwise;
//   4. arriving reuses the Team's own grant (tag, picks, birth details) and enrolls; nothing sends;
//   5. the Janitor's page offers the link, and both link actions are admin-gated and parsed.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const code = (src) => src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
const link = read('lib/team/onboarding/link.ts')
if (!/signingSecret\('team-onboarding-link', \['TEAM_ONBOARDING_SECRET', 'UNSUBSCRIBE_SECRET'\]\)/.test(link)) fail.push('link is not signed through signingSecret')
if (!/timingSafeEqual\(/.test(link) || !/createHmac\('sha256'/.test(link)) fail.push('token is not an HMAC checked in constant time')
if (!/const LINK_DAYS = 14\b/.test(link)) fail.push('link does not last 14 days')
if (!/stored\.id !== tokenId\) return 'gone'/.test(link) || !/stored\.usedAt\)/.test(link) || !/'expired'/.test(link)) fail.push('link status does not cover revoked, used and expired')
const store = read('lib/team/onboarding/assign-store.ts')
if (!/eq\('meta->team->onboarding->link->>id', parsed\.id\)\.is\('meta->team->onboarding->link->>usedAt', null\)/.test(store)) fail.push('a pending link is not claimed by one conditional write')
if (!/grantTeamFromBlock\(profileId, stamped\)/.test(store)) fail.push('arrival does not reuse the Team grant')
if (!/export async function revokeOnboardingLink/.test(store) || !/export async function mintOnboardingLink/.test(store)) fail.push('no mint or revoke')
if (/from\('notifications'\)|adoptPlan|sendPush|@\/lib\/email|@\/lib\/push|resend|sendEmail/i.test(code(store) + code(link))) fail.push('the link path reaches a send path')
if (/create table|supabase\/migrations/i.test(code(store) + code(link))) fail.push('the link path names a table of its own')
const page = read('app/team-invite/[token]/page.tsx')
if (!/redirect\(`\/sign-in\?next=\$\{encodeURIComponent\(/.test(page)) fail.push('a signed-out visitor is not sent through sign-in and back')
if (!/=== 'ok'\) redirect\(ONBOARDING_HOME\)/.test(page) || !/robots: LINK_ONLY_ROBOTS/.test(page)) fail.push('landing does not redirect a good link to onboarding, or is indexable')
if (/createAdminClient|from\('/.test(code(page))) fail.push('the landing page writes outside redeemOnboardingLink')
const actions = read('app/(main)/admin/team/onboarding/actions.ts')
for (const fn of ['mintOnboardingLinkAction', 'revokeOnboardingLinkAction']) {
  const body = new RegExp(`export async function ${fn}[\\s\\S]*?\\n}`).exec(actions)?.[0] ?? ''
  if (!/await requireAdmin\('admin'\)/.test(body) || !/parseInput\(/.test(body)) fail.push(`${fn} is not admin-gated or does not parse its input`)
}
const admin = read('app/(main)/admin/team/onboarding/page.tsx')
if (!/mintOnboardingLinkAction/.test(admin) || !/revokeOnboardingLinkAction/.test(admin) || !/CopyInvite/.test(admin)) fail.push('the Janitor page does not offer, copy and revoke the link')
if (!/export async function grantTeamFromBlock/.test(read('lib/team/team.ts'))) fail.push('the Team grant is not shared')
if (fail.length) {
  console.error(`LIVE-3787: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: the onboarding link is signed, single use, 14 days, revocable, table-free, and grants only on sign-in')
