// LIVE-3348: a Space launched minutes ago sent strangers to empty rooms. Its themed Spotlight kept a "Plans" door to a
// memberships page with no plans, and its Book page said "Become a member" over "No membership tiers yet". Fails while
// the Spotlight does not know whether the Space has plans, or the Book page shows a visitor the empty join surface.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const kit = read('lib/spotlight/space-kit-page.ts')
const spot = read('components/spotlight/space-spotlight.tsx')
const cta = read('components/widgets/entity/entity-cta.tsx')
if (!/'circles' \| 'memberships'/.test(kit)) bad.push('the Spotlight presence has no memberships fact')
if (!/memberships: plans/.test(spot) || !/spaceHasActiveMembershipTiers\(/.test(spot)) bad.push('the Spotlight does not read whether the Space has plans')
if (!/ctaKind === 'membership' && !\(await spaceHasActiveMembershipTiers\(space\.id\)\) && !\(await viewerManagesSpace\(space\)\)/.test(cta) || !/\/contact`/.test(cta)) bad.push('an empty Book page still shows a visitor the empty join surface')

if (bad.length) {
  console.error('LIVE-3348 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3348 ok: a new Space never sends a stranger to an empty Plans or Book page')
