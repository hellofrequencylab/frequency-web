// EMAIL-138: time-to-rebook and win-back follow-ups. Fails when either starter is gone, when the rebook stops
// following the person's own rhythm, or when a new booking no longer moves a waiting one to the new visit.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const starters = read('lib/spaces/autopilot-starters.ts')
const enroll = read('lib/spaces/drip-enroll.ts')
const bad = []
if (!/kind: 'booking_rebook',[\s\S]{0,200}anchor: \{ kind: 'after_usual_gap' \}/.test(starters)) bad.push('no rebook starter on the usual gap')
if (!/kind: 'booking_winback',[\s\S]{0,200}anchor: \{ kind: 'after_quiet', days: QUIET_DAYS \}/.test(starters)) bad.push('no win-back starter')
if (!/export const QUIET_DAYS = 60\n/.test(starters)) bad.push('the win-back is not 60 days')
if (!/export function usualGapDays\(visits: readonly Date\[\]\): number \| null/.test(starters)) bad.push('no usual-gap reader')
if (!/moment\.usualGapDays = usualGapDays\(await readVisits\(rhythm\.spaceId, rhythm\.email, rhythm\.profileId\)\)/.test(enroll)) bad.push('the enroll does not read the rhythm')
if (!/if \(starter && \(await moveWaitingStarter\(starter, spaceId, sequenceId, contactId, \{ nextRunAt, context \}\)\)\) return \{ enrolled: true \}/.test(enroll))
  bad.push('a new booking does not move a waiting rebook or win-back')
if (!read('lib/spaces/drip-enroll.test.ts').includes('EMAIL-138')) bad.push('the EMAIL-138 test is missing')
if (bad.length) {
  console.error('EMAIL-138: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-138: a Space nudges a regular when their usual gap passes and wins back someone quiet for 60 days')
