// LIVE-4240: /about is the owner's "circles, not walls" page. Measures the consequence on the body that renders
// when no document is published: the route draws FrequencyAbout, the team and advisors are named with round photos
// that exist on disk, no photo is captioned, the answers /what-is-frequency and /the-lab redirect readers to are
// still on the page, it ends on Join Crew to /pricing, and no price is typed.
import { existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const route = readFileSync('app/(marketing)/about/page.tsx', 'utf8')
const body = readFileSync('components/frequency/site/pages/about/frequency-about.tsx', 'utf8')
const css = readFileSync('app/themes/frequency/site-pages-about.css', 'utf8')

assert(/if \(!isWellFormed\(published\)\)[\s\S]*<FrequencyAbout \/>/.test(route), '/about does not fall back to the coded About page')
assert(/Circles, not walls\./.test(body) && /Bridges, not towers\./.test(body), 'the hero lost its line')
for (const name of ['Daniel Tyack', 'Emily Rajcic', 'Bob Taylor', 'Rick Barrera']) assert(body.includes(`name: '${name}'`), `${name} is missing`)
assert(!/<figcaption/.test(body), 'the photos carry no captions')
assert(/b\.props\.id === 'ab-faq'/.test(body) && /faqSchema\(questions\)/.test(body), 'the questions and their FAQPage node left the page')
const crew = body.slice(body.indexOf('id="crew"'))
assert(/href=\{SITE\.pricing\}>\s*Join Crew/.test(crew), '/about must close on Join Crew to /pricing')
assert(!/\$\d|\d+ ?%[^,)'"`]/.test(body), '/about must not type a price or fee')
const files = new Set([...body.matchAll(/\bat\('([\w-]+)'\)|\{ name: '([a-z]+)', alt/g)].map((m) => m[1] ?? m[2]))
assert(files.size >= 14, `expected the page's photos, found ${files.size}`)
for (const f of files) assert(existsSync(`public/images/about/${f}.jpg`), `missing photo ${f}.jpg`)
assert(/prefers-reduced-motion:reduce\)\{[^@]*\.ab-drift\{animation:none\}/.test(css), 'the photo drift ignores reduced motion')
console.log(`/about draws the circles page: four people, ${files.size} photos, the questions kept, closing on Join Crew.`)
