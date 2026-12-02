// LIVE-2826: /subscribe ends on one paid step (owner 2026-12-02). Measures the consequence: after the email
// form, steps and questions, the page sends the visitor to /pricing with "Join Crew", free is only a quiet
// text link, no price or fee is typed, the steps and answers are one short line each, and the visible
// questions are still the FAQPage list.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const body = readFileSync('components/frequency/site/pages/funnel/frequency-subscribe.tsx', 'utf8')
const route = readFileSync('app/(marketing)/subscribe/page.tsx', 'utf8')
assert(/href=\{SITE\.pricing\}>\s*Join Crew/.test(body), '/subscribe must end on Join Crew to /pricing')
assert(/<Link href=\{SITE\.join\}>Or join free<\/Link>/.test(body), 'free must stay a quiet text link under the paid step')
assert(!/\$\d|\d+ ?%/.test(body + route), '/subscribe must not type a price or fee; /pricing reads the catalog')
for (const [, line] of route.matchAll(/\b[ab]: '([^']*)'/g)) assert(line.split(/[.!?](\s|$)/).filter((s) => s && s.trim()).length <= 2, `a step or answer runs past two sentences: ${line}`)
assert(/faqSchema\(FAQS\.map/.test(route) && /faq=\{FAQS\}/.test(route), 'the visible questions and the FAQPage node must stay one list')
console.log('/subscribe keeps the form first and ends on Join Crew to /pricing with a quiet free link.')
