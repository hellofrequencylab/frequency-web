// LIVE-2823: /courses ends on one paid step for the hosts it trains (owner 2026-12-02). Measures the
// consequence: the closer sends hosts to /pricing with "See Founding Year pricing", free is only a quiet
// text link to the Space builder, no price or fee is typed, the lede leads with the host's pain, and the
// page and its description drop the room imagery.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const src = readFileSync('components/frequency/site/pages/courses/courses.tsx', 'utf8')
const page = readFileSync('app/(marketing)/courses/page.tsx', 'utf8')
assert(/href=\{SITE\.pricing\}>\s*See Founding Year pricing/.test(src), '/courses closer must send hosts to /pricing with "See Founding Year pricing"')
assert(/<Link href=\{SITE\.createSpace\}>Or open your Space free<\/Link>/.test(src), 'free must stay a quiet text link under the paid step')
assert(!/\$\d|\d+ ?%/.test(src), '/courses must not type a price or fee; /pricing reads the catalog')
assert(/lede="Hosting on your own is a lot to figure out\./.test(src), 'the lede must lead with the host’s pain')
assert(!/holding a room/.test(src + page) && !/<KeepGoing\b/.test(src), 'the room imagery and the free-only band stay gone')
console.log('/courses ends on See Founding Year pricing to /pricing, with free as a quiet link and no typed price.')
