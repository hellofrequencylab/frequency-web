// LIVE-2822: /about ends on one paid step (owner 2026-12-02). Measures the consequence on the template that
// renders the page (no published document exists for 'about'): the closing CallToAction is "Join Crew" to
// /pricing, no price, fee or percentage is typed, a host still has a quiet door, and the cut arc trio and
// "what we hand you" timeline stay gone.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const src = readFileSync('lib/page-editor/templates/about.ts', 'utf8')
const close = src.slice(src.indexOf("id: 'ab-cta'"))
assert(/ctaPrimaryLabel: 'Join Crew',\s*ctaPrimaryHref: '\/pricing'/.test(close), '/about must close on Join Crew to /pricing')
assert(!/\$\d|\d+ ?%|Zero percent|finder/i.test(src), '/about must not type a price or fee; /pricing reads the catalog')
assert(/ctaSecondaryHref: '\/spaces'/.test(src.slice(0, src.indexOf("id: 'ab-story'"))), 'the hero keeps a quiet host door')
assert(!/id: 'ab-arc'|id: 'ab-asks'/.test(src), 'the arc trio and the asks timeline stay cut')
console.log('/about closes on Join Crew to /pricing, types no price, and keeps a quiet host door.')
