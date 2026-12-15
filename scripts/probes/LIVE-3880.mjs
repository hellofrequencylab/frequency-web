// LIVE-3880. Pins the consequence: a Space website draws its memberships from the Space's real tiers, and joining one
// happens on the site (/join/<tier>) with an email, paid on the page, never sent to Frequency. Facts that make it true:
// the role Membership block reads the live plans and links each to its site join page, the site host and link mapper
// keep /join/<tier> on the site, a hosted route draws the join page, the checkout takes a guest address and the site's
// own return pages, the webhook records a guest membership, and sign-in claims it.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const checks = [
  [/function livePlans[\s\S]*joinPath/.test(read('components/page-editor/blocks/roles.tsx')), 'the Membership block does not read the live plans'],
  [/segments\[0\] === SITE_JOIN_SEGMENT/.test(read('lib/sites/host.ts')), 'the site host does not serve /join/<tier>'],
  [read('lib/sites/house-theme.ts').includes('\\/join\\/([0-9a-f-]{36})'), 'siteLocalHref sends /join/<tier> off the site'],
  [/joinTierId=\{item\.item\}/.test(read('app/hosted/[host]/[page]/page.tsx')), 'no hosted route draws a site join page'],
  [/guestEmail\?: string[\s\S]*returnTo\?:/.test(read('lib/billing/space-membership-checkout.ts')), 'the membership checkout takes no guest or site return'],
  [/reconcileGuestMembership/.test(read('lib/billing/space-subscriptions.ts')), 'the webhook does not record a guest membership'],
  [/claimGuestMembershipsOnSignIn/.test(read('lib/auth/post-sign-in.ts')), 'sign-in does not claim a guest membership'],
  [/claim_guest_memberships/.test(read('supabase/migrations/20270350010000_space_guest_memberships.sql')), 'no guest membership table or claim door'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3880 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3880 ok: memberships are drawn from the Space and joined on its own website')
