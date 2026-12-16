// SCAN-1639 probe: the Collective card on /pricing sells the Founding Year in both periods, like Business. On Monthly
// (the page opens there) its button read "Start a Collective" and opened /spaces/new?plan=collective, the free builder
// headed "Always free", which has no Collective payment in it (pricing paths audit 2026-12-16, walked in Chrome).
// Owner card 2026-12-16: "Sell the Founding Year, like Business".
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`SCAN-1639: ${m}`); process.exit(1) }
const src = readFileSync('components/frequency/site/pages/pricing/frequency-pricing.tsx', 'utf8')
if (!/if \(plan === 'business' \|\| plan === 'collective'\) \{\s*\/\/ ONE OFFER/.test(src)) fail('the Collective card still has its own Monthly offer and button')
if (!/view\.cta\?\.href === view\.ctaYear\?\.href/.test(src)) fail('a one-offer card still offers "Or pay monthly", which shows the same Year')
console.log('SCAN-1639: Collective sells the Founding Year on Monthly and Yearly, both opening the on-page checkout')
