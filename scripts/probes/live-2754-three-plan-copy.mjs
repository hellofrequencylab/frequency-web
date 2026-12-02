// LIVE-2754 (owner 2026-12-02, thread "Simplify pricing to three tiers"): the pricing model and the member app
// tell the same three-plan story as /pricing. PLAN_STORY names Crew, Business and Collective; the /pricing FAQ,
// the calculator and the plan picture drop the free Space rung; the member pricing box on /upgrade and Space
// billing opens on the three plans with Network one click down and joining free as a line; "Beta pricing" is
// retired for "Founding"; Crew yearly reads yearlyFromMonthly and the annual note; and a Founding Year link opens
// the box on its plan's Yearly. Reads the source; prints what is still missing.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
/** Source with comments removed, so a note about the old copy never counts as the copy. */
const code = (p) =>
  read(p)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .split('\n')
    .map((l) => l.replace(/(^|[^:'"`])\/\/.*$/, '$1'))
    .join('\n')
const bad = []

// 1. The spine tells the three-plan story.
const story = code('lib/pricing/plan-story.ts')
if (!/ladder:\s*'Three plans/.test(story)) bad.push('PLAN_STORY.ladder does not tell the three-plan story')
if (/Host free with Crew|Six tiers|Hosting a Space is free|hosting it is free|A free Space sells nothing/i.test(story))
  bad.push('PLAN_STORY still says hosting is free, Host free with Crew, or the six-tier ladder')
if (!/crew:[\s\S]*?CRM, email, automations, website, team roles and Programs/.test(story)) bad.push('PLAN_STORY.crew does not name the leadership tools Crew brings')

// 2. "Beta pricing" is retired on every surface a reader sees.
for (const f of [
  'components/frequency/site/pages/pricing/plan-motion.tsx',
  'components/frequency/site/pages/pricing/plan-ladder.tsx',
  'components/frequency/site/pages/pricing/frequency-pricing.tsx',
  'components/pricing/member-pricing-box.tsx',
  'lib/pricing/member-pricing.ts',
  'lib/pricing/pricing-grid.ts',
  'components/page-editor/blocks/dawn.tsx',
]) {
  if (/Beta pric/i.test(code(f))) bad.push(`${f} still says "Beta pricing" or "Beta price"; the one name is Founding`)
}
// and the tests no longer carve it out.
if (/replace\(\/Beta pricing\//.test(read('components/frequency/site/pages/pricing/frequency-pricing.test.tsx')))
  bad.push('the /pricing test still strips "Beta pricing" before asserting no beta')
if (/withoutCollectiveNote/.test(read('lib/pricing/pricing-grid.test.ts'))) bad.push('the pricing grid test still lets the Collective say beta')

// 3. The member pricing box opens on the three plans; Network is one click down; joining is a line.
const model = code('lib/pricing/member-pricing.ts')
if (!/PRICING_TIER_KEYS = \['crew', 'business', 'collective', 'network'\]/.test(model)) bad.push('the member pricing box still draws a Member or a free Space rung')
if (!/PRICING_FRONT_KEYS[^=]*= \['crew', 'business', 'collective'\]/.test(model)) bad.push('the member pricing box does not open on Crew, Business and Collective')
if (!/CRM, email, automations, website, team roles and Programs/.test(model)) bad.push('the Crew rung does not list the leadership tools')
if (!/joinLine/.test(model)) bad.push('joining free is not a line under the plans')
if (/Ten months of the monthly price|Or two months free yearly/.test(model)) bad.push('the box notes still type the yearly discount instead of reading it')
const box = code('components/pricing/member-pricing-box.tsx')
if (/crewAmount \* 10/.test(box) || !/yearlyFromMonthly\(crewAmount\)/.test(box)) bad.push('Crew yearly in the box is not yearlyFromMonthly')
if (/2 months free|two months free/i.test(box)) bad.push('the box types "2 months free" instead of reading it')
if (!/initialPlan/.test(box) || !/initialPeriod/.test(box)) bad.push('the box cannot open on a plan and period from the link')
if (!/choose\('network'\)/.test(box)) bad.push('Network is not one click down in the box')

// 4. The billing page hands ?plan= and ?period= to the box, and a Founding Year link lands on Yearly.
const billingPage = code('app/(main)/spaces/[slug]/settings/billing/page.tsx')
if (!/searchParams/.test(billingPage) || !/initialPeriod=\{initialPeriod\}/.test(billingPage)) bad.push('Space billing does not read ?plan= and ?period=')
if (!/initialPlan=\{initialPlan\}/.test(code('app/(main)/spaces/[slug]/settings/billing/billing-body.tsx'))) bad.push('the billing body does not pass the plan to the box')
if (!/settings\/billing\?plan=\$\{plan\}&period=year/.test(code('lib/pricing/founding-links.ts'))) bad.push('a Founding Year link for an owner does not open on that plan, yearly')

// 5. /pricing: the plan ladder (which replaced the walk-through, owner 2026-12-02), the plan picture and the
// FAQ name the three plans. The ladder has no Free Space step, opens on the featured plan (Business), and
// types no yearly discount of its own.
const ladder = code('components/frequency/site/pages/pricing/plan-ladder.tsx')
const pricingBody = code('components/frequency/site/pages/pricing/frequency-pricing.tsx')
if (!/LADDER_PLANS = \['member', \.\.\.FRONT_PLANS\]/.test(pricingBody) || /Free Space/.test(ladder)) bad.push('the ladder still walks a Free Space step')
if (!/front\.find\(\(o\) => o\.featured\)/.test(pricingBody)) bad.push('the ladder does not open on the recommended plan')
if (/2 months free/.test(ladder)) bad.push('the ladder types "2 months free"')
const motion = code('components/frequency/site/pages/pricing/plan-motion.tsx')
if (/by\.get\('free'\)/.test(motion) || /Host free/.test(motion)) bad.push('the plan picture still opens on a free Space column')
const faq = code('app/(marketing)/pricing/pricing-faq.ts')
if (/hosting a Space are free|Hosting the Space itself is free|on Free \(the owner\)/.test(faq)) bad.push('the /pricing FAQ still says hosting a Space is free')
if (!/three plans/.test(faq)) bad.push('the first /pricing answer does not name the three plans')
if (!/Spaces opened before then, and creator Spaces you claim, stay free/.test(faq)) bad.push('the FAQ does not say the Spaces open today and claimed Spaces stay free')
const front = code('components/frequency/site/pages/pricing/frequency-pricing.tsx')
if (/Back the community with Crew/.test(front)) bad.push('the /pricing hero still frames Crew as backing the community')
if (!/Every tool to lead your own Space/.test(front)) bad.push('the Crew card does not name the leadership tools')

// 6. Member-app copy no longer says a Space hosts free or Crew is free.
if (/A Space hosts free/.test(code('components/pricing/upgrade-moment.tsx'))) bad.push('the upgrade moment still says a Space hosts free')
if (/Crew, which is free to start/.test(code('components/pricing/authoring-access-note.tsx'))) bad.push('the authoring note still says Crew is free')
if (/back the community, and get room to host more/.test(code('app/(main)/upgrade/page.tsx'))) bad.push('/upgrade still sells Crew as room to host more')
if (/0% on every plan/.test(code('lib/pricing/meter-upsell.ts'))) bad.push('the meter upsell promises 0% on every plan, Crew included')

// 7. The add-ons list on /pricing names no free rung, and Crew is a plan, not an add-on.
const addons = code('lib/pricing/pricing-addons.ts')
if (/A free Space/.test(addons) || /`Free \$\{count/.test(addons)) bad.push('the /pricing add-ons list still names a free Space rung')
if (/key: 'crew'/.test(addons)) bad.push('the /pricing add-ons list still sells Crew as an add-on')
if (/Crew members and every Space/.test(addons)) bad.push('the Tips add-on still names Crew members and every Space')

// 8. The crawler corpus reads the spine and the yearly note.
const llms = code('app/llms.txt/route.ts')
if (/hosting is free with Crew/i.test(llms)) bad.push('llms.txt still types "hosting is free with Crew"')
if (/two months free/.test(llms) || !/yearlyNote\(\)/.test(llms)) bad.push('llms.txt types "two months free" instead of reading yearlyNote()')

// 9. Page-editor plan defaults carry the three plans, not the free Space rung.
for (const f of ['components/page-editor/blocks/dawn.tsx', 'components/page-editor/blocks/collections.tsx']) {
  const src = code(f)
  if (/Host free\. The whole thing\.|Back the community, host a little more/.test(src)) bad.push(`${f} block defaults still carry the free Space card or the old Crew tagline`)
  if (!/name: 'Business'/.test(src)) bad.push(`${f} block defaults do not offer Business`)
}

// 10. The member app says what a new Space costs from the beta clock, never a typed "free" or an early Crew rule.
const launch = code('lib/core/launch-dates.ts')
if (!/export function newSpacePlanLine/.test(launch)) bad.push('there is no newSpacePlanLine reading the beta clock')
for (const f of [
  'app/(main)/spaces/new/create-space-wizard.tsx',
  'app/(main)/spaces/operating/page.tsx',
  'components/pricing/upgrade-moment.tsx',
]) {
  const src = code(f)
  if (/Free, upgrade any time|'Free to start'|Comes with Crew\. One connected|A Space comes with Crew, and taking/.test(src)) bad.push(`${f} still types what a new Space costs`)
  if (!/newSpacePlanLine\(\)/.test(src)) bad.push(`${f} does not read newSpacePlanLine()`)
}

// 11. Space billing has the add-ons one click down (R5).
if (!/addOnHref\(key\)/.test(code('app/(main)/spaces/[slug]/settings/billing/billing-body.tsx'))) bad.push('Space billing has no add-on links under the pricing box')

// 12. The FAQ and the box notes read their figures.
if (/a free Space sells nothing/i.test(faq)) bad.push('the downgrade answer still says a free Space sells nothing')
if (/BETA_ENDS_DAY_LABEL\}, 20\d\d/.test(faq)) bad.push('the /pricing FAQ types the beta year instead of reading BETA_ENDS_ON')
if (/instead of ten/.test(model)) bad.push('the Network year note types "ten" months instead of reading ANNUAL_MONTHS_FREE')
if (/\['Page', 'Full site'/.test(model)) bad.push('the comparison grid gives Crew a page while its feature list names a website')

// 13. The pricing editor template reads the live spine; it never freezes the six-tier story to dodge a recapture.
const template = read('lib/page-editor/templates/pricing.ts')
if (/CAPTURED_FREE_TAGLINE|PLAN_STORY as LIVE_PLAN_STORY|Six tiers, one verb each|Host free with Crew/.test(template))
  bad.push('the pricing editor template holds the pre-LIVE-2754 story instead of reading PLAN_STORY')

if (bad.length) {
  console.error('LIVE-2754 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-2754 holds: PLAN_STORY, the /pricing FAQ, calculator and plan picture, and the member pricing box name the three plans; Founding replaces Beta pricing; Crew yearly is read.')
