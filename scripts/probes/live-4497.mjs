// LIVE-4497: one link takes a seeded Space's owner from claim to the Founding Year checkout, and a Space on a private theme
// can buy its public twin (Shear -> Boutique) on the plan page, so a Founding Year and the theme rights are one sitting.
import { readFileSync } from 'node:fs'

const fails = []
const need = (ok, words) => { if (!ok) fails.push(words) }
const read = (f) => readFileSync(f, 'utf8')
const action = read('app/spaces/claim/[token]/actions.ts')
need(/redirect\(claimLandingHref\(res\.slug, claimThenPlan\(then\)\)\)/.test(action), 'the claim does not go on to the plan named in ?then=')
const page = read('app/spaces/claim/[token]/page.tsx')
need(page.includes('claimPagePath(token, then)'), 'signing in on the claim page drops ?then=')
const then = read('lib/spaces/claim-then.ts')
need(then.includes("`/spaces/${slug}/settings/billing?plan=${then}&period=year`"), 'the claim does not land on the Yearly plan page')
need(/shear: \{ id: 'boutique'/.test(read('lib/theme/sale-twins.ts')), 'Shear has no public twin on sale')
need(/'boutique'/.test(read('lib/theme/exclusive-sale.ts').match(/SELLABLE_THEMES[^\n]*/)?.[0] ?? ''), 'Boutique is not on the sale list')
need(read('components/themes/own-this-theme-button.tsx').includes('saleTwinOf(wornThemeId)'), 'the Own This Theme button does not offer the twin')
need(/saleTwinOf\(wornTheme\)[\s\S]{0,120}<OwnThisThemeButton/.test(read('app/(main)/spaces/[slug]/settings/billing/billing-body.tsx')), 'the plan page has no Own This Theme button for the twin')
need(/buysOwnPlan = spaceTier === t\.key && named === t\.key && !!space\.unpaidClaim/.test(read('components/pricing/member-pricing-box.tsx')), 'a claimed Space on an unpaid plan cannot buy that plan from the claim link')

if (fails.length) {
  console.error('LIVE-4497 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4497: claim -> Founding Year in one link; Shear Space can own Boutique on the plan page')
