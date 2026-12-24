// EMAIL-130: Resend's free Marketing plan holds only 3 segments and every campaign broadcast makes its own
// `campaign:<id>` segment, so the send must delete finished ones first. Fails when the broadcast send no
// longer prunes sent/orphan campaign segments before it creates the new one, or the test that locks it is gone.
import { readFileSync, existsSync } from 'node:fs'
const src = readFileSync('lib/email-studio/broadcast.ts', 'utf8')
const bad = []
const prune = src.indexOf('await pruneFinishedCampaignSegments(')
const create = src.indexOf('resend.segments.create(')
if (prune < 0) bad.push('sendCampaignAsBroadcast never calls pruneFinishedCampaignSegments')
else if (create < 0 || prune > create) bad.push('the prune does not run before the new segment is created')
if (!/resend\.segments\.remove\(/.test(src)) bad.push('no finished segment is ever deleted')
if (!/startsWith\(BROADCAST_NAME_PREFIX\)/.test(src)) bad.push('the prune is not limited to campaign: segments')
const test = existsSync('lib/email-studio/broadcast.test.ts') ? readFileSync('lib/email-studio/broadcast.test.ts', 'utf8') : ''
if (!test.includes('EMAIL-130')) bad.push('the EMAIL-130 test block is missing')
if (bad.length) {
  console.error('EMAIL-130: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-130: finished campaign segments are deleted before each broadcast makes a new one')
