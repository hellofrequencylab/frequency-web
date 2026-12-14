// LIVE-3782: a practice sandbox Space never emails a real person, never takes money, never reaches an outside
// service and is never counted. Consequence measured, from the tree: every refused path asks the one guard, and
// the guard's answers are the ruled ones.
//   1. email: a Space campaign drain rewrites a sandbox send to its owner; the provider call refuses reserved
//      test domains (example.test); the email check blocks them; personal outreach stops for a sandbox;
//   2. money: every Space checkout creator (tickets, shop, memberships, donations, the Space plan, a domain
//      purchase) refuses a sandbox before Stripe is called;
//   3. outside services: custom domain connect, one-click DNS, Spotlight host, website publish, calendar connect
//      and the sync run, Zoom connect and Zoom meetings refuse a sandbox;
//   4. analytics: track() drops an event naming a sandbox Space, and the Google exclusion covers the team tag.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const has = (p, re, why) => { if (!re.test(read(p))) fail.push(`${p}: ${why}`) }

const guard = read('lib/spaces/sandbox-guard.ts')
for (const fn of ['isSandboxSpace', 'sandboxRefusal', 'sandboxRefusalForSlug', 'sandboxDeliveryAddress']) {
  if (!new RegExp(`export async function ${fn}\\(`).test(guard)) fail.push(`guard lacks ${fn}`)
}
if (!/profileAccountEmail\(owner\)/.test(guard)) fail.push('a sandbox send is not rewritten to the owner\'s own address')
has('lib/spaces/sandbox.ts', /export function isReservedTestAddress\(/, 'no reserved test address check')
has('lib/spaces/sandbox.ts', /export const SANDBOX_OFF = /, 'no refusal sentence')

// 1. Email.
has('lib/spaces/email.ts', /await sandboxDeliveryAddress\(spaceId, p\.to as string\)[\s\S]{0,400}if \(!to\)/, 'campaign drain does not rewrite a sandbox send')
has('lib/email.ts', /if \(isReservedTestAddress\(payload\.to\)\)[\s\S]{0,120}return \{ id: null \}/, 'provider call still reaches reserved test domains')
has('lib/email-studio/send-check.ts', /isReservedTestAddress\(input\.to\)\) block\('test_address'/, 'email check does not block example.test')
has('lib/spaces/drip-runner.ts', /isSandboxSpace\(spaceId\)\) return \{ kind: 'stop', reason: 'sandbox' \}/, 'personal outreach does not stop for a sandbox')

// 2. Money: every Space checkout creator.
has('lib/billing/tickets.ts', /sandboxRefusal\(sellerSpaceId\)/, 'ticket checkout ignores sandboxes')
has('lib/commerce/checkout.ts', /sandboxRefusal\(seller\.owner_space_id\)/, 'shop checkout ignores sandboxes')
has('lib/billing/space-membership-checkout.ts', /isSandboxSpace\(space\.id\)\) return \{ reason: 'billing_off' \}/, 'membership checkout ignores sandboxes')
has('lib/billing/space-donation-checkout.ts', /sandboxRefusal\(space\.id\)/, 'donation checkout ignores sandboxes')
has('lib/billing/space-plan-checkout.ts', /isSandboxSpace\(spaceId\)\) return null/, 'Space plan checkout ignores sandboxes')
has('app/(main)/spaces/[slug]/manage/layout/domain-purchase-actions.ts', /sandboxRefusal\(auth\.spaceId\)/, 'domain purchase ignores sandboxes')

// 3. Outside services.
const layout = read('app/(main)/spaces/[slug]/manage/layout/actions.ts')
if ((layout.match(/sandboxRefusal\(auth\.spaceId\)/g) ?? []).length < 3) fail.push('website publish, domain connect and one-click DNS do not all refuse a sandbox')
const spot = read('app/(main)/spaces/[slug]/manage/spotlight/actions.ts')
if (!/!\(await isSandboxSpace\(space\.id\)\)/.test(spot) || !/sandboxRefusal\(managed\.space\.id\)/.test(spot)) fail.push('Spotlight host or Spotlight domain ignores sandboxes')
has('app/(main)/spaces/[slug]/settings/calendar/calendar-sync-actions.ts', /sandboxRefusal\(admin\.space\.id\)/, 'calendar connect ignores sandboxes')
has('lib/calendar-sync/run.ts', /isSandboxSpace\(space\.id\)\) return \{ ok: false/, 'calendar sync run ignores sandboxes')
has('lib/integrations/zoom/actions.ts', /sandboxRefusalForSlug\(returnSlug\)/, 'Zoom connect ignores sandboxes')
has('lib/spaces/booking-meeting.ts', /space\?\.is_sandbox === true\) return/, 'a sandbox booking still makes a Zoom meeting')

// 4. Analytics.
has('lib/analytics/track.ts', /props\.spaceId \?\? props\.space_id[\s\S]{0,200}isSandboxSpace\(spaceRef\)\) return false/, 'track() records sandbox events')
has('lib/analytics/server-google-policy.ts', /from\('member_tags'\)[^\n]*eq\('tag_key', 'team'\)/, 'Google exclusion does not cover the team tag')

if (fail.length) {
  console.error(`LIVE-3782: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: a sandbox Space mails only its owner, takes no money, reaches no outside service and is not counted')
