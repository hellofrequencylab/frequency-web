// EMAIL-179 (screen D7): the picked audience leads with its count, reads a saved audience's rules in words and shows
// some of the people on it, resolved the way a send resolves.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const ui = read('components/spaces/email/email-audiences.tsx')
const core = read('lib/spaces/email-audiences-core.ts')
const loader = read('lib/spaces/email-audiences.ts')
const aud = read('lib/spaces/audiences.ts')
if (!/people get it today/.test(ui) || !/text-display-h3/.test(ui)) bad.push('the count does not lead')
if (!/export function audienceRuleLines/.test(core) || !/picked\.rules\.map/.test(ui)) bad.push('saved audience rules are not shown in words')
if (!/export async function sampleAudiencePeople/.test(aud) || !/resolveAudience\(spaceId, filter\)/.test(aud.slice(aud.indexOf('export async function sampleAudiencePeople')))) bad.push('people are not resolved the way a send resolves')
if (!/sampleAudiencePeople\(spaceId, pickedFilter/.test(loader) || !/Some of the people on it/.test(ui)) bad.push('no people on the audience')
if (bad.length) {
  console.error('EMAIL-179: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-179: Audiences follow D7')
