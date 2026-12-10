// HYG-264: the weekly AI-search guidance watch flagged changed pages into a settings row nobody read, and the
// flag could never be cleared, so a later change went unnoticed. Reads the wiring: Site Watch reads the flags,
// raises a guidance.review finding, and /admin/site-watch can accept a reviewed page as the new baseline.
import { readFileSync } from 'node:fs'
const run = readFileSync('lib/site-watch/run.ts', 'utf8')
const rules = readFileSync('lib/site-watch/rules.ts', 'utf8')
const watch = readFileSync('lib/ai/discovery-guidance-watch.ts', 'utf8')
const page = readFileSync('app/(main)/admin/site-watch/page.tsx', 'utf8')
const action = readFileSync('app/(main)/admin/site-watch/actions.ts', 'utf8')
const bad = []
if (!/guidance: \(\) => readGuidanceReview\(\)/.test(run)) bad.push('Site Watch does not read the guidance flags')
if (!/kind: 'guidance\.review'/.test(rules)) bad.push('no guidance.review finding')
if (!/export function acceptGuidanceChange/.test(watch)) bad.push('a reviewed change cannot become the baseline')
if (!/markGuidanceReviewedAction/.test(page) || !/requireAdmin\('janitor'\)/.test(action)) bad.push('no janitor-gated Mark reviewed on /admin/site-watch')
if (bad.length) { console.error('HYG-264 FAIL:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log('HYG-264 ok: changed AI-search guidance pages surface in Site Watch and can be marked reviewed')
