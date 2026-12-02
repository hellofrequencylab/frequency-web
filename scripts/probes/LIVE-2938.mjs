// LIVE-2938: the founder sequences load into the Frequency Space paused and personal, each personal step can be
// sent as a test to the editor's own inbox, and a walkthrough booker gets two switch-gated follow-ups (a nudge
// for an unconfirmed hold, a same-day note after a no-show) through the existing outbox, once per booking.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const copy = read('lib/crm/founder-outreach-copy.ts')
const impl = read('lib/spaces/automation.ts')
const actions = read('lib/spaces/automation-actions.ts')
const panel = read('components/spaces/automation/sequences-panel.tsx')
const follow = read('lib/crm/walkthrough-followups.ts')
const handlers = read('lib/queue/handlers.ts')
const booking = read('lib/spaces/booking.ts')
const deal = read('lib/crm/creator-deal.ts')
const fails = []
const need = (ok, msg) => { if (!ok) fails.push(msg) }

// A. Load founder sequences, paused, personal, from Daniel, 30 a day, idempotent by name.
need(/export function founderSequenceSeeds\(/.test(copy), 'no founderSequenceSeeds')
const load = impl.slice(impl.indexOf('export async function loadFounderSequences('), impl.indexOf('// ── TEMPLATES'))
need(load.includes('requireSpaceEditor(spaceId)'), 'loading is not editor-gated')
need(load.includes('CREATOR_CALL_SPACE_SLUG'), 'loading is not limited to the Frequency Space')
need(/enabled: false/.test(load) && /mode: 'personal'/.test(load), 'sequences are not created paused and personal')
need(load.includes('FOUNDER_FROM_NAME') && load.includes('FOUNDER_DAILY_CAP'), 'From name or daily cap not set')
need(/have\.has\(seed\.name\)/.test(load), 'loading is not idempotent by name')
need(/reply_in_thread: s\.replyInThread/.test(load), 'reply_in_thread not carried')
need(/export async function loadFounderSequences\(/.test(actions) && panel.includes('Load founder sequences'), 'no load button')

// Test send to the editor's own email.
const test = impl.slice(impl.indexOf('export async function sendSequenceStepTest('), impl.indexOf('// ── FOUNDER SEQUENCES'))
need(test.includes('requireSpaceEditor(spaceId)') && test.includes('getCachedUser()'), 'test send not gated or not to own email')
need(test.includes("'OUTREACH_FROM_DOMAIN'") && test.includes('personalEmailBody(') && test.includes('[Test]'), 'test send skips the personal path')
need(!/enroll/i.test(test.replace(/enrolls nobody/g, '')), 'test send enrolls')
need(panel.includes('Send me a test') && /sendSequenceStepTest\(spaceId, stepId\)/.test(panel), 'no test button')

// B. Walkthrough follow-ups.
need(/envFlag\('WALKTHROUGH_FOLLOWUPS_ENABLED'\)/.test(follow), 'follow-ups not behind the envFlag')
need(/canEmailContact\(email, 'transactional'/.test(follow), 'follow-ups skip the transactional consent bar')
need(follow.includes('dedupeKey') && follow.includes('withWalkthroughFollowupSent('), 'follow-ups have no once-only marker')
need(/\[WALKTHROUGH_NUDGE_KIND\]: runWalkthroughNudge/.test(handlers) && /\[WALKTHROUGH_MISSED_KIND\]: runWalkthroughMissed/.test(handlers), 'handlers not registered on the outbox')
need(/scheduleWalkthroughNudge\(\{ bookingId: placed\.bookingId/.test(booking), 'a guest hold does not queue the nudge')
need(/scheduleWalkthroughMissed\(bookingId\)/.test(booking), 'a member no-show does not queue the missed note')
need(/scheduleWalkthroughMissedForContact\(/.test(deal), 'the Deal No-show does not queue the missed note')
const held = deal.slice(deal.indexOf('export async function onCreatorCallHeld('), deal.indexOf('export async function onCreatorCallBooked('))
need(/stopDripEnrollments\(\{ spaceId, email: input\.email, reason: 'booked' \}\)/.test(held), 'a hold does not stop the founder drip')
need(/^WALKTHROUGH_FOLLOWUPS_ENABLED=$/m.test(read('.env.example')), '.env.example does not list the switch blank')
need(read('docs/RUNBOOKS.md').includes('## Walkthrough follow-ups'), 'no RUNBOOKS activation section')

if (fails.length) { console.error('LIVE-2938 FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('LIVE-2938 ok: founder sequences load paused, steps test-send to the editor, walkthrough follow-ups are gated and once only.')
