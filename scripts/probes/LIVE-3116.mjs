// LIVE-3116: public pages say Frequency is in open beta now (owner 2026-12-04: "consider we are in open Beta now").
// Fails on the tree before: every /for/<type> page a FlowWeb note links to showed "Opening January 1, 2027" in its
// hero, and the "Where is Frequency available?" answers (those pages, the home page, the North County hub,
// llms.txt) said Frequency opens on January 1, so a person we just invited read that it was not open yet.
import { readFileSync } from 'node:fs'

const bad = []
const read = (f) => readFileSync(f, 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '')
if (!/export const OPEN_BETA_LABEL = "Open beta now"/.test(readFileSync('lib/site.ts', 'utf8'))) bad.push('no OPEN_BETA_LABEL in lib/site.ts')
if (!/const OPENING = OPEN_BETA_LABEL/.test(read('components/frequency/site/pages/funnel/niche/niche-door.tsx'))) bad.push('the /for/<type> hero pill does not say open beta now')
for (const f of ['lib/marketing/funnel-config.ts', 'lib/marketing/quick-answers.ts', 'app/llms.txt/route.ts', 'app/llms-full.txt/route.ts']) {
  const s = read(f)
  if (/[Oo]pens in \$\{FOUNDING_PLACE\}|town opens|starting \$\{OPENING_DATE_LABEL\}/.test(s)) bad.push(`${f} still says Frequency opens on a date`)
  if (!/open beta/.test(s)) bad.push(`${f} does not say open beta`)
}
if (bad.length) {
  console.error(bad.map((x) => `✗ ${x}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3116: public pages and answers say Frequency is in open beta now')
