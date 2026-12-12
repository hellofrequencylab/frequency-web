#!/usr/bin/env node
// LIVE-3670 (owner ruling 2026-12-12, pricing card 3): Vera is included, fair use, on every paid plan, and the $20
// Vera AI add-on leaves sale. A Space that already bought it keeps billing and keeps its keys until it cancels.
// Measures the consequence in the code that sells and shows it: no new checkout can charge the AI add-on, the
// Resonance keys ride every paid depth set, and no public or in-Space surface offers or prices it.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const bad = []

const plans = read('lib/pricing/plans.ts')
if (!/export const ADDONS_ON_SALE: readonly AddonKey\[\] = \['custom_domain'\]/.test(plans)) bad.push('ADDONS_ON_SALE is not the custom domain alone')
const business = plans.slice(plans.indexOf('export const BUSINESS_DEPTH_ENTITLEMENT_KEYS'), plans.indexOf('const CREW_SPACE_EXCLUDED_KEYS'))
if (!business.includes("'crm.resonance'") || !business.includes("'crm.resonance_ai'")) bad.push('the Business depth set does not carry the Resonance keys')
// Existing buyers: the key stays known, so their subscription item still maps and their keys stay on.
if (!/ai: \['crm\.resonance', 'crm\.resonance_ai'\]/.test(plans)) bad.push('the ai add-on key was removed, so existing buyers would lose their mapping')

const checkout = read('lib/billing/space-plan-checkout.ts')
if (!/a !== null && addonOnSale\(a\)/.test(checkout)) bad.push('a new checkout can still charge an add-on that is off sale')

const grid = read('lib/pricing/pricing-grid.ts')
if (/key: 'addon_ai'/.test(grid) || /key: 'space_crm_resonance_ai'/.test(grid) || /key: 'space_vera'/.test(grid)) bad.push('the pricing grid still shows the add-on or an unenforced Vera count')
if (!/source: \{ from: 'vera' \}/.test(grid) || !/VERA_FAIR_USE = 'Included, fair use'/.test(grid)) bad.push('the pricing grid has no "Included, fair use" Vera row')
if (/key: 'ai',\s*\n\s*label: 'Vera AI'/.test(grid)) bad.push('planExtras still sells Vera AI')

const addons = read('lib/pricing/pricing-addons.ts')
if (/key: 'vera_ai'/.test(addons)) bad.push('the /pricing add-ons list still sells Vera AI')
if (!/key: 'vera',\s*\n\s*name: 'Vera',\s*\n\s*price: 'Included'/.test(addons)) bad.push('the /pricing add-ons list does not say Vera is included')

const faq = read('app/(marketing)/pricing/pricing-faq.ts')
if (/Vera AI add-on/.test(faq) || !/q: 'Is Vera included\?'/.test(faq)) bad.push('the pricing questions still describe a Vera AI add-on')

if (/vera_ai/.test(read('app/(main)/spaces/[slug]/settings/billing/billing-body.tsx'))) bad.push('Space billing still links a Vera AI add-on')
if (/vera_ai/.test(read('lib/pricing/addon-links.ts'))) bad.push('the add-on link table still routes Vera AI')
if (/recommendedAddons: \['ai'\]/.test(read('lib/spaces/modes.ts'))) bad.push('a Space mode still recommends the AI add-on')
if (/addons: \['ai'\]/.test(read('lib/pricing/pricing-page.ts'))) bad.push('a persona door still prices the AI add-on')
if (/\+ Vera AI/.test(read('lib/marketing/funnel-config.ts'))) bad.push('a funnel page still lists "+ Vera AI"')
if (/name: 'Vera AI', price:/.test(read('lib/page-editor/templates/pricing.ts'))) bad.push('the editable pricing template still sells Vera AI')
if (/Vera AI and a custom domain included/.test(read('components/frequency/site/pages/pricing/frequency-pricing.tsx'))) bad.push('the Collective card still sells Vera AI as its extra')

if (bad.length) {
  console.error(`LIVE-3670 FAIL:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3670 ok: Vera AI is off sale, included fair use on every paid plan, and existing buyers keep their keys.')
