// LIVE-2652: a claim starts the Creator Concierge, a creator's reply wakes it, the queue runs it, every
// send passes the three switches, the model never writes the words, and a team reply stops it.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = []
const need = (cond, msg) => { if (!cond) fail.push(msg) }

const claim = read('lib/events/claim-concierge.ts')
need(/await startCreatorConcierge\(\{[\s\S]{0,200}contactId: captured\.contactId/.test(claim), 'a claim does not start the concierge')

const hook = read('app/api/webhooks/inbound-email/route.ts')
need(/routed\.status === 'recorded'[\s\S]{0,120}nudgeConciergeOnReply\(routed\.conversationId\)/.test(hook), 'a creator reply does not wake the concierge')

const handlers = read('lib/queue/handlers.ts')
need(/\[CONCIERGE_JOB_KIND\]:[^\n]*runCreatorConciergeStep/.test(handlers), 'the queue has no concierge handler')

const c = read('lib/concierge/creator-concierge.ts')
need(/envFlag\('CREATOR_CONCIERGE_ENABLED'\)[\s\S]{0,200}isAutonomySwitchOn\(\)[\s\S]{0,40}isBreakerArmed\(\)/.test(c), 'the three switches are not all checked')
need(/if \(!\(await switchesOn\(\)\)\) return held\(/.test(c), 'a send does not stop when a switch is off')
need(/if \(humanTookOver\(messages\)\)[\s\S]{0,160}status: 'paused'/.test(c), 'a team reply does not stop Vera')
need(/mentionsMoney\(words\) \? \(\{ move: 'handoff' \}/.test(c), 'a money word is not forced to a person')
need(/validateAndPlaceBooking\(/.test(c) && /readCalendarBlocks\(rootSpaceId/.test(c), 'booking or the Frequency calendar check is missing')
need(!/completeText\([\s\S]{0,400}body:/.test(c), 'the model output reaches a message body')

const msgs = read('lib/concierge/creator-messages.ts')
need(/CONCIERGE_SIGNATURE = 'The Frequency team'/.test(msgs) && /CONCIERGE_DISCLOSURE/.test(msgs), 'signature or disclosure missing')
need(!msgs.includes('—'), 'an em dash in the concierge copy')

need(/^CREATOR_CONCIERGE_ENABLED=$/m.test(read('.env.example')), 'the switch is not listed in .env.example')
need(/^## Creator Concierge$/m.test(read('docs/RUNBOOKS.md')), 'no runbook gate')

if (fail.length) {
  console.error(`LIVE-2652 FAIL:\n- ${fail.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-2652 ok: claim starts the concierge, replies wake it, three switches gate every send, a team reply stops it')
