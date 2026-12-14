// LIVE-3785: team onboarding check-off. An Auto task is checked off by a proof that reads what the teammate
// made; the one action that records a lesson asks the gate first; a refused check-off says why; and "Was this
// clear?" sends a no to the Help gaps store. Fails while any of those is missing.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []

const proofs = read('lib/team/onboarding/proofs.ts')
if (!/export async function runProof\(key: string, profileId: string, sandboxSpaceId: string \| null\)/.test(proofs)) bad.push('lib/team/onboarding/proofs.ts has no runProof(key, profileId, sandboxSpaceId)')
const keys = [...proofs.matchAll(/^  (?:'(L\d\.\d+)'|([ABC]\d+)): /gm)].map((m) => m[1] ?? m[2])
if (keys.length < 50) bad.push(`only ${keys.length} Auto tasks have a proof (50 expected)`)
for (const core of ['A1', 'A7', 'B5', 'C5', 'C14']) if (!keys.includes(core)) bad.push(`core task ${core} has no proof`)
if (/\.(insert|update|upsert|delete)\(/.test(proofs)) bad.push('a proof writes to the database')

const gate = read('lib/team/onboarding/task-gate.ts')
if (!/runProof\(/.test(gate) || !gate.includes('TEAM_ONBOARDING_CATEGORY')) bad.push('there is no check-off gate for onboarding tasks')
const action = read('app/(main)/journeys/[slug]/learn/actions.ts')
const gateAt = action.indexOf('taskCheckBlock(')
const tickAt = action.indexOf('await completeLesson(')
if (gateAt === -1 || tickAt === -1 || gateAt > tickAt) bad.push('the lesson complete action records a task before asking the gate')
if (!/setRefusal\(res\.error\)/.test(read('components/journey/v2/learn/learn-player.tsx'))) bad.push('the player swallows a refused check-off')

const clarity = read('app/(main)/journeys/[slug]/play/task-actions.ts')
if (!/logHelpQuery\(/.test(clarity) || !/deflected: true/.test(clarity)) bad.push('"Was this clear?" does not reach the Help gaps store')
if (!/canEnterJourney\(entry\)/.test(clarity)) bad.push('"Was this clear?" does not check the caller is on the track')
if (!read('components/team/onboarding/task-clarity.tsx').includes('Was this clear?')) bad.push('the task panel does not ask "Was this clear?"')
if (!read('scripts/admin-client-baseline.txt').includes('lib/team/onboarding/proofs.ts')) bad.push('proofs.ts is not registered for its service-role reads')

if (bad.length) {
  console.error('LIVE-3785 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log(`LIVE-3785 ok: ${keys.length} proofs, a gate inside the complete action, and "Was this clear?" into Help gaps`)
