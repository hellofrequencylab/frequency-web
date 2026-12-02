// LIVE-2951: below the plan ladder, /pricing is a short tail (owner 2026-12-02, the approved pricing
// concept: "Nine sections become five"). Consequences, read from source: the Collective or Network
// explainer is folded into the Network section instead of a section of its own, the ladder picture that
// repeated the ladder is gone, the add-ons and sales fees sit behind one click, and the page shows six
// questions.
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const bad = []
const body = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')
const addons = read('components/frequency/site/pages/pricing/pricing-addons.tsx')
const motion = read('components/frequency/site/pages/pricing/plan-motion.tsx')
const faq = read('app/(marketing)/pricing/pricing-faq.ts')

if (/id="collective-or-network"/.test(body)) bad.push('Collective or Network is still a section of its own')
if (/PlanLadderMotion/.test(body + motion)) bad.push('the ladder picture still repeats the plan ladder')
const network = body.slice(body.indexOf('id="network"'), body.indexOf('</section>', body.indexOf('id="network"')))
if (!/<OwnersMotion /.test(network)) bad.push('the Collective or Network picture is not in the Network section')
if (!/<details className="pb-compare">[\s\S]*id="sales"[\s\S]*<\/details>/.test(addons)) bad.push('the add-ons and sales fees are not one click down')
if ((addons.match(/<section /g) ?? []).length !== 1) bad.push('the add-ons are still more than one section')
const front = faq.slice(faq.indexOf('const FRONT_QUESTIONS'), faq.indexOf('] as const', faq.indexOf('const FRONT_QUESTIONS')))
const n = (front.match(/^\s+'[^']+\?',$/gm) ?? []).length
if (n !== 6) bad.push(`the page shows ${n} questions, not six`)

if (bad.length) {
  console.error(`LIVE-2951 fails:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-2951 holds: /pricing ends in a short tail: Network with the Collective or Network picture, add-ons one click down, six questions.')
