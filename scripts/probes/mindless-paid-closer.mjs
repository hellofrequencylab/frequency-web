// LIVE-2825: /mindless ends on one paid step (owner 2026-12-02). Measures the consequence: after the timer,
// the page sends the visitor to /pricing with "Join Crew", free is only a quiet text link, no price or fee is
// typed, the timer still comes first, and the closer promises no wellness outcome.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

// The closer is the kit's PaidCloser (check:marketing-kit keeps section markup out of route files).
const src = readFileSync('app/(marketing)/mindless/page.tsx', 'utf8')
const kit = readFileSync('components/frequency/site/pages/shared/paid-closer.tsx', 'utf8')
assert(/<PaidCloser\s+audience="member"/.test(src), '/mindless must end on the member paid step')
assert(/member: \{[^}]*cta: 'Join Crew'[^}]*free: 'Or join free', freeHref: SITE\.join/.test(kit), 'the member step is Join Crew, with free as a quiet link')
assert(/<Link className="btn fq-iri-btn" href=\{SITE\.pricing\}>/.test(kit), 'the paid step goes to /pricing')
assert(!/\$\d|\d+ ?%/.test(src + kit), '/mindless must not type a price or fee; /pricing reads the catalog')
assert(src.indexOf('<FrequencyMindlessTimer />') < src.indexOf('<PaidCloser'), 'the timer must come before the paid step')
const closer = src.slice(src.indexOf('<PaidCloser'))
assert(!/\b(heal|cure|anxiety|stress-free|calmer|better sleep)/i.test(closer), 'the closer must not promise a wellness outcome')
console.log('/mindless runs the timer first, then ends on Join Crew to /pricing with a quiet free link.')
