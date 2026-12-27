// EMAIL-149 (ADR-2043): Vera writes the first Tell your people note from the item's own facts. Fails when the sheet
// cannot ask Vera, when the facts come from the browser instead of the server, or when a bad answer is not dropped.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const core = read('lib/ai/tell-people-note-core.ts')
const vera = read('lib/ai/tell-people-note.ts')
const action = read('lib/spaces/tell-people-actions.ts')
const sheet = read('components/spaces/tell-people-sheet.tsx')
const bad = []
if (!/export function parseTellNote\(/.test(core) || !/Never invent/.test(core)) bad.push('no checked parse or no-invention rule')
if (!/featureOverBudget\(FEATURE, actor\.spaceId\)/.test(vera) || !/aiRateLimited\(FEATURE, actor\.profileId\)/.test(vera)) bad.push('Vera is not budget and rate gated')
if (!/envFlag\('EMAIL_VERA_COMPOSE_ENABLED'\)/.test(action) || !/caps\.canEditProfile/.test(action) || !/e\.host_space_id !== spaceId/.test(action)) bad.push('the action does not gate on the switch, the editor and the Space')
if (!/writeTellPeopleNote\(plan\.spaceId, plan\.kind, plan\.itemId\)/.test(sheet) || !/if \(touched\.current\) return/.test(sheet)) bad.push('the sheet does not ask Vera, or overwrites the host')
if (!/'tell-people': 1,/.test(read('lib/ai/budget.ts'))) bad.push('no budget key')
if (!read('lib/ai/tell-people-note-core.test.ts').includes('EMAIL-149')) bad.push('the EMAIL-149 test is missing')
if (bad.length) {
  console.error('EMAIL-149: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-149: Vera writes the first Tell your people note from server-read facts; the host stays the author')
