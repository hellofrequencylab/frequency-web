#!/usr/bin/env node
// LIVE-2830 (R8, owner ruling 2026-12-02): a Space owned by a member who pays for Crew gets every management
// tool (CRM, playbooks, email, reporting, automations, the multi-page website, team roles, Programs) at the
// free Space meter sizes, never a selling key, behind the CREW_SPACE_TOOLS switch. "Pays for Crew" is one
// shared predicate (billed crew column plus a paying status), used by the tools and by tips and donations.
// Fails on the tree before the change: no switch, no key set, no namespace, and no sync at any seam.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []

// The switch: envFlag, listed blank, gate in the runbook.
const billed = read('lib/pricing/billed-crew.ts')
if (!/CREW_SPACE_TOOLS_FLAG = 'CREW_SPACE_TOOLS'/.test(billed) || !/envFlag\(CREW_SPACE_TOOLS_FLAG\)/.test(billed))
  bad.push('the CREW_SPACE_TOOLS switch is not read through envFlag (lib/pricing/billed-crew.ts)')
if (!/^CREW_SPACE_TOOLS=$/m.test(read('.env.example'))) bad.push('.env.example does not list CREW_SPACE_TOOLS blank')
if (!/^## Crew Space tools$/m.test(read('docs/RUNBOOKS.md'))) bad.push('docs/RUNBOOKS.md has no "Crew Space tools" activation gate')
if (/process\.env\.CREW_SPACE_TOOLS/.test(billed + read('lib/spaces/entitlements.ts')))
  bad.push('CREW_SPACE_TOOLS is read from process.env by hand')

// The predicate: billed crew AND a paying status, never the comp or the beta grant.
if (!/export function isBilledCrew/.test(billed)) bad.push('there is no shared isBilledCrew predicate')
if (!/'active', 'past_due'/.test(billed) || !/isPaid\(billedTier\(row\.membership_tier\)\)/.test(billed))
  bad.push('isBilledCrew does not require the billed crew column and an active or past_due status')
const paying = read('lib/pricing/paying-accounts.ts')
if (!/select\(BILLED_CREW_COLUMNS\)[\s\S]*?isBilledCrew\(/.test(paying)) bad.push('tips and donations do not use isBilledCrew')
if (!/if \(betaCrewCountsAsPaying\(\)\) return true/.test(paying)) bad.push('the beta exception in profilePaysForCrew is gone')

// The key set: the Business depth minus sending identity and custom domain, and no plan of its own.
const plans = read('lib/pricing/plans.ts')
if (!/export const CREW_SPACE_ENTITLEMENT_KEYS/.test(plans)) bad.push('there is no CREW_SPACE_ENTITLEMENT_KEYS set')
if (!/CREW_SPACE_EXCLUDED_KEYS[^\n]*SPACE_EMAIL_CUSTOM_IDENTITY_KEY, 'custom_domain'/.test(plans))
  bad.push('the Crew key set does not drop the sending identity and custom domain keys')
if (/SPACE_PLANS[^\n]*'crew'|crew: CREW_SPACE_ENTITLEMENT_KEYS/.test(plans)) bad.push('Crew became a Space plan (meters and selling would move)')

// The namespace union: read only with the switch on, explicit-false revoke kept, collision guarded.
const ents = read('lib/spaces/entitlements.ts')
if (!/export const CREW_SPACE_NAMESPACE = 'crew'/.test(billed) || !/export const CREW_NAMESPACE = CREW_SPACE_NAMESPACE/.test(ents))
  bad.push('there is no reserved crew namespace')
if (!/export function spaceCrewEntitlements[\s\S]*?if \(!crewSpaceToolsOn\(\)\) return \{\}/.test(ents))
  bad.push('the crew namespace is read with the switch off')
if (!/spaceBillingEntitlements\(space\), spaceCrewEntitlements\(space\)[\s\S]*?if \(top\[key\] === false\) continue/.test(ents))
  bad.push('spaceEntitlements does not union the crew namespace under the explicit-false revoke')
if (!/RESERVED_ENTITLEMENT_NAMESPACES\.has\(def\.key\)/.test(read('lib/spaces/function-toggle.ts')))
  bad.push('a function key can clobber the crew namespace')

// The sync, and every seam that can change the answer.
const sync = read('lib/pricing/crew-space-sync.ts')
if (!/export async function syncCrewSpaceEntitlements/.test(sync)) bad.push('there is no syncCrewSpaceEntitlements')
if (!/if \(!crewSpaceToolsOn\(\)\) return \{ ok: true, reason: 'flag_off' \}/.test(sync)) bad.push('the sync is not a no-op with the switch off')
const seams = {
  'app/api/webhooks/stripe/route.ts': /const setTier = async[\s\S]*?await syncCrewSpaceEntitlements\(profileId\)/,
  'lib/billing/checkout.ts': /membership_payment_status: 'active'[\s\S]*?await syncCrewSpaceEntitlements\(profileId\)/,
  'lib/spaces/provision.ts': /await syncCrewSpaceEntitlements\(profileId\)/,
  'lib/spaces/claim.ts': /await syncCrewSpaceEntitlements\(profileId\)/,
  'app/(main)/admin/spaces/[id]/lifecycle-actions.ts': /await syncCrewSpaceEntitlements\(newOwner\)/,
  'app/(main)/upgrade/actions.ts': /\.update\(\{ membership_tier: next \}\)[\s\S]*?await syncCrewSpaceEntitlements\(profile\.id\)/,
}
for (const [file, re] of Object.entries(seams)) if (!re.test(read(file))) bad.push(`${file} does not sync the Crew Space tools`)

// The bundle owner pays for Crew, and their Spaces follow the bundle both ways.
const hook = read('app/api/webhooks/stripe/route.ts')
if ((hook.match(/reconcileBundleSubscription\(sub, event\.created[^\n]*\.handled\) \{\n[^\n]*\n\s*await syncCrewSpaceEntitlements\(sub\.metadata\?\.owner_id\)/g) ?? []).length < 2)
  bad.push('the bundle update and delete branches do not sync the owner\'s Crew Space tools')
if (!/household_bundle_id/.test(billed) || !/row\.household_bundle_id === row\.id/.test(billed)) bad.push('isBilledCrew does not count the bundle owner')
if (!/row\.last_stripe_event_at/.test(billed)) bad.push('isBilledCrew reads an unwritten status as not paying even after a Stripe event')

// A stale checkout return link never revives an ended subscription.
if (!/ENDED_SUBSCRIPTION_STATUSES\.has\(sub\.status\)\) return null/.test(read('lib/billing/checkout.ts')))
  bad.push('confirmCheckout writes a paying status without checking the subscription is still live')

// The sync never loses a concurrent write.
if (!/query\.eq\('entitlements', JSON\.stringify\(row\.entitlements\)\)/.test(sync)) bad.push('the sync write is not compare-and-swap')

// The backfill for members who paid before the switch, linked from the runbook.
if (!existsSync('scripts/maintenance/crew-space-backfill.mts') || !/scripts\/maintenance\/crew-space-backfill\.mts/.test(read('docs/RUNBOOKS.md')))
  bad.push('there is no Crew Space backfill linked from the runbook')

// The teases name and link the same door, and the CRM tease no longer types a plan name.
const crm = read('app/(main)/spaces/[slug]/crm/page.tsx')
if (/See what Business adds|"Business keeps/.test(crm) || !/href=\{crmWall\.href\}/.test(crm)) bad.push('the CRM tease still types Business or links away from its own door')
if (!/href=\{programWallHref\(slug, viewerIsOwner\)\}/.test(read('app/(main)/spaces/[slug]/settings/program/page.tsx')))
  bad.push('the Program tease link is not read from the same door as its label')
if (!/&& viewerIsOwner\) \{\n\s*return \{ label: tierLabelOnAxis\(target\.axis, target\.tier\), href: CREW_DOOR_HREF/.test(read('lib/spaces/tool-wall.ts')))
  bad.push('the Crew door is offered to a viewer who does not own the Space')

// The wall names Crew as the lowest door with the switch on.
if (!/crewSpaceToolsOn\(\) && CREW_SPACE_ENTITLEMENT_KEYS\.includes\(wanted\)\) return \{ axis: 'tier', tier: 'crew' \}/.test(read('lib/pricing/beta-notice.ts')))
  bad.push('the upgrade notice still names Business for a Crew Space tool with the switch on')

for (const t of ['lib/pricing/billed-crew.test.ts', 'lib/pricing/crew-space-sync.test.ts'])
  if (!existsSync(t)) bad.push(`${t} is missing`)

if (bad.length) {
  console.error(bad.map((b) => `✗ ${b}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-2830: a billed Crew owner’s Space gets the management tools behind CREW_SPACE_TOOLS, never selling')
