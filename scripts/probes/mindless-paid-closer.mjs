// LIVE-2825: /mindless ends on one paid step (owner 2026-12-02). Measures the consequence: after the timer,
// the page sends the visitor to /pricing with "Join Crew", free is only a quiet text link, no price or fee is
// typed, the timer still comes first, and the closer promises no wellness outcome.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const src = readFileSync('app/(marketing)/mindless/page.tsx', 'utf8')
assert(/href=\{SITE\.pricing\}>\s*Join Crew/.test(src), '/mindless must end on Join Crew to /pricing')
assert(/<Link href=\{SITE\.join\}>Or join free<\/Link>/.test(src), 'free must stay a quiet text link under the paid step')
assert(!/\$\d|\d+ ?%/.test(src), '/mindless must not type a price or fee; /pricing reads the catalog')
assert(src.indexOf('<FrequencyMindlessTimer />') < src.indexOf('className="closer"'), 'the timer must come before the paid step')
const closer = src.slice(src.indexOf('className="closer"'))
assert(!/\b(heal|cure|anxiety|stress-free|calmer|better sleep)/i.test(closer), 'the closer must not promise a wellness outcome')
console.log('/mindless runs the timer first, then ends on Join Crew to /pricing with a quiet free link.')
