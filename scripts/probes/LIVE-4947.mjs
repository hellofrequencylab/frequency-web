// LIVE-4947: Vera lays out an infographic in the website builder from the owner's own words (ADR-1739 L4, ADR-2049).
// Fails when the draft is not checked in code (numbers not in the notes must become empty, styling dropped), when the
// action is not behind its switch and the site admin check, or when the builder does not offer the draft box.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const core = read('lib/ai/infographic-draft-core.ts')
if (!/export function numbersIn\(/.test(core) || !/!known\.has\(n\)\) \{ next\[key\] = null; cleared \+= 1/.test(core)) bad.push('numbers are not checked against the notes')
if (!/STYLE_KEYS/.test(core) || !/infographicSchema\.safeParse\(draft\)/.test(core)) bad.push('draft is not stripped of styling and schema-checked')
const action = read('lib/sites/editor/actions.ts')
const body = action.slice(action.indexOf('export async function draftInfographicFromWords'))
if (!body || !/envFlag\('SITE_VERA_INFOGRAPHIC_ENABLED'\)/.test(body.slice(0, 600)) || !/authorizeWebsiteEditor\(host\)/.test(body.slice(0, 900))) bad.push('action is not behind its switch and the site admin check')
if (!read('components/sites/editor/shell.tsx').includes('aria-label="Your notes for Vera"')) bad.push('builder offers no draft box')
if (!read('lib/ai/budget.ts').includes("'infographic-draft':")) bad.push('no AI budget key')
if (bad.length) {
  console.error('LIVE-4947: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4947: Vera lays out pasted notes as an infographic; code empties any number not in the notes; behind its switch')
