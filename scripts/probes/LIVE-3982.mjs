// LIVE-3982 probe: a tap on a frequ.co link lands on a Frequency page with an allowlisted utm pair and the
// code's id, so GA4 files local group posts, flyers, tags and outreach links under their real source
// instead of Direct. Every pair the door can stamp must be one the analytics sanitizer keeps.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3982: ${m}`); process.exit(1) }
const route = readFileSync('app/q/[slug]/route.ts', 'utf8')
if (!/NextResponse\.redirect\(tagged\(target, code\.source_tag, code\.id\)\)/.test(route)) fail('a url code still lands with no utm marks')
if (!/NextResponse\.redirect\(tagged\(shortcut\.url, code\.source_tag, code\.id\)\)/.test(route)) fail('a one-link splash still lands with no utm marks')
if (!/searchParams\.set\('utm_campaign', codeId\)/.test(route)) fail('the landing does not carry the code id')
const sanitize = readFileSync('lib/analytics/sanitize.ts', 'utf8')
const pairs = new Set((sanitize.match(/const pairs = \[([^\]]*)\]/)?.[1] ?? '').match(/'[^']+'/g)?.map((p) => p.slice(1, -1)) ?? [])
const stamped = [...route.matchAll(/return \['([a-z_-]+)', '([a-z_]+)'\]/g)].map((m) => `${m[1]}/${m[2]}`)
if (stamped.length < 2) fail('no source pairs found in scanSourcePair')
for (const p of stamped) if (!pairs.has(p)) fail(`the door stamps ${p}, which the analytics sanitizer drops`)
console.log(`LIVE-3982: frequ.co landings carry ${stamped.length} allowlisted source pairs and the code id`)
