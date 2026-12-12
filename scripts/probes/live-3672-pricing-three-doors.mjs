#!/usr/bin/env node
// LIVE-3672 (owner rulings 2026-12-12, cards 1 and 3: three doors, every tool inside; Vera included): /pricing says
// every paid plan has every tool and the plans differ by size and selling, names the same five jobs /features is
// built on, keeps the Founding Year as the one offer above the fold, and lists at most two add-ons.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const bad = []
const page = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')

if (!/const DOORS_LINE =\s*\n\s*'Join free\. Every paid plan has every tool, Vera included\./.test(page)) bad.push('the plans section does not say every paid plan has every tool')
if (!/<p className="pb-note">\{DOORS_LINE\}<\/p>/.test(page)) bad.push('the doors line is not rendered under the plans heading')
const jobs = [...page.matchAll(/\{ name: '([^']+)', tools: '/g)].map((m) => m[1])
if (JSON.stringify(jobs) !== JSON.stringify(['Be found', 'Gather', 'Teach and guide', 'Get paid', 'Keep in touch'])) bad.push(`the five jobs are ${JSON.stringify(jobs)}`)
if (!/FIVE_JOBS\.map/.test(page)) bad.push('the five jobs are not rendered')
if (!/<Link href="\/features">See every tool<\/Link>/.test(page)) bad.push('the plans section does not link to /features')
// The Founding Year stays the one offer above the fold (owner card 2026-12-11).
if (!/id="founding" aria-label="The Founding Year"/.test(page)) bad.push('the Founding Year facts left the hero')

const addons = read('lib/pricing/pricing-addons.ts')
const paidKeys = [...addons.slice(addons.indexOf('export function pricingAddOns')).matchAll(/paid\.push\(\{\s*\n\s*key: '([^']+)'/g)].map((m) => m[1])
if (paidKeys.length > 2) bad.push(`more than two add-ons on sale: ${paidKeys.join(', ')}`)
if (paidKeys.includes('vera_ai')) bad.push('Vera AI is still an add-on')
if (!/<h3 className="pa-h">With Network<\/h3>/.test(read('components/frequency/site/pages/pricing/pricing-addons.tsx'))) bad.push('the Network extras are still mixed into the add-ons')

const story = read('lib/pricing/plan-story.ts')
if (!/everyTool:\s*\n\s*'Every paid plan has every tool, Vera included\./.test(story)) bad.push('PLAN_STORY.everyTool does not say every paid plan has every tool')
if (!/\$\{PLAN_STORY\.everyTool\}/.test(read('app/(marketing)/pricing/pricing-faq.ts'))) bad.push('the pricing FAQ does not read PLAN_STORY.everyTool')
if (!/\$\{PLAN_STORY\.collectiveNow\} It is/.test(read('app/(marketing)/pricing/pricing-faq.ts'))) bad.push('the pricing FAQ still sells Vera AI as a Collective extra')
if (/Vera AI included/.test(story.slice(story.indexOf('collectiveNow:')))) bad.push('PLAN_STORY.collectiveNow still sells Vera AI')

if (bad.length) {
  console.error(`LIVE-3672 FAIL:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3672 ok: /pricing is three doors with every tool inside, five jobs, Founding Year on top, two add-ons.')
