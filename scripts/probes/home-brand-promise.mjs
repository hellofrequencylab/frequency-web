import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const page = readFileSync('components/frequency/site/pages/home/frequency-home.tsx', 'utf8')
const hero = page.match(/<h1 className="h-xl">([\s\S]*?)<\/h1>/)?.[1]
assert.ok(hero, 'Home must expose its hero heading')
// Inspect the exact source element; this is an assertion, never HTML sanitization.
assert.equal(hero.replace(/\s+/g, ' ').trim(), '<Sided e={<>You bring people together. <em className="fq-iri-text">We help you keep it going.</em></>} p={<>Find a gathering <em className="fq-iri-text">near you.</em></>} />')
assert.ok(hero.includes('<Sided'), 'Keep distinct first steps for the host and the visitor')
assert.ok(readFileSync('lib/seo/frequency-pages.ts', 'utf8').includes("headline: 'You bring people together. We help you keep it going.'"), 'Search headline must agree')
assert.ok(!page.includes('Start with one Thursday.'), 'A generic home must not invent a weekday')
console.log('Home gives guests a local invitation and matches host copy to search metadata.')
