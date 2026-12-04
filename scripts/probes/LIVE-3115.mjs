// LIVE-3115: founder outreach says the beta is open now (owner 2026-12-04: "consider we are in open Beta now").
// Fails on the tree before: the come host and good to meet you first notes said "We're beta launching Frequency",
// which reads as a beta that has not started yet, and the Deal drawer's notes said the same.
import { readFileSync } from 'node:fs'

const bad = []
const copy = readFileSync('lib/crm/founder-outreach-copy.ts', 'utf8')
const drawer = readFileSync('lib/crm/deal-email-templates.ts', 'utf8')
for (const [f, s] of [['founder-outreach-copy', copy], ['deal-email-templates', drawer]]) {
  if (/beta launching/i.test(s.replace(/^\s*\/\/.*$/gm, ''))) bad.push(`${f} still says "beta launching"`)
}
if ((copy.replace(/^\s*\/\/.*$/gm, '').match(/the beta is open now/g) ?? []).length < 3) bad.push('come host, met and venue first notes do not all say the beta is open now')
if (!/says the beta is open now, never that it is coming/.test(readFileSync('lib/crm/founder-outreach-copy.test.ts', 'utf8'))) bad.push('no test holds the open beta wording')
if (bad.length) {
  console.error(bad.map((x) => `✗ ${x}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3115: founder outreach and Deal drawer notes say the beta is open now')
