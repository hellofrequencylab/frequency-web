#!/usr/bin/env node
// LIVE-4482 (owner 2026-12-17 01:39Z: "Hero spacing on /pricing is lame. Bring that all up." and "I want single page
// checkout with the expanding checkout box we used for events ... The other page is for the funnels. Pricing page needs
// to be more direct and detailed."): the Business and Collective buttons on /pricing open a checkout box right under
// them, saying what is charged today and every fact of the deal, then take the email and the card on the page
// (CheckoutPanel as a layer). /founding/<plan> stays as the funnel page. The slim hero sits tighter so the plans come up.
import { existsSync, readFileSync } from 'node:fs'

const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const bad = []
const claimFile = 'components/frequency/site/pages/pricing/founding-claim.tsx'
const claim = existsSync(claimFile) ? code(readFileSync(claimFile, 'utf8')) : ''
const page = code(readFileSync('components/frequency/site/pages/pricing/frequency-pricing.tsx', 'utf8'))
const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')

if (!/export function FoundingClaim\(/.test(claim)) bad.push('there is no on-page Founding checkout box on /pricing')
if (!/startFounderGuestCheckout\(/.test(claim) || !/startFounderCheckout\(/.test(claim)) bad.push('the box does not use the Founding checkout /founding uses')
if (!/<CheckoutPanel\s+layer/.test(claim) || !/onFellBack=\{fallBackToHosted\}/.test(claim)) bad.push('the box does not render the on-page card form with the hosted fallback')
if (!/aria-expanded=\{open\}/.test(claim)) bad.push('the button does not expand its box')
if (!/claim: \{ month: null, year: yearClaim \}/.test(page) || !/view\.claim = \{ month: yearClaim, year: yearClaim \}/.test(page) || !/period: 'month',\s*today:/.test(page)) bad.push('Business Monthly, Business Year and Collective do not all carry an on-page checkout')
if (!/function PlanCta\(/.test(page) || !/<FoundingClaim label=\{cta\.label\}/.test(page)) bad.push('the plan buttons still leave the page for /founding')
if (!/rows: yearDeal\.rows/.test(page)) bad.push('the box does not list the same facts as the card')
if (!/\.phero\.pb-hero\.is-slim \.crumbs\{position:absolute/.test(css) || !/\.phero\.pb-hero\.is-slim \.wrap\{padding-top:clamp\(84px/.test(css)) bad.push('the slim hero is not tightened')

if (bad.length) {
  console.error('LIVE-4482 fails:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4482 holds: the Founding buttons on /pricing open their checkout box on the page, and the hero sits tighter.')
