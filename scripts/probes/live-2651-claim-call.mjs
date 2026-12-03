// LIVE-2651: a claimed found event becomes a warm creator lead. The claim opens a lead and a deal on
// Frequency's own pipeline, tells the team, and shows the organizer one next step: a free 10-minute
// walkthrough on the creator-call service (LIVE-2841). Fails while any link in that chain is missing.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const drafts = read('lib/events/event-drafts.ts')
const concierge = read('lib/events/claim-concierge.ts')
const call = read('lib/events/creator-call.ts')
const page = read('app/(main)/events/[slug]/event-member-page.tsx')

if (!/await onEventClaimed\(\{ eventId,/.test(drafts)) bad.push('claimEvent does not hand the claim to onEventClaimed')
if (!concierge.includes('captureLead(')) bad.push('a claim captures no lead on the root Space')
if (!concierge.includes('createDealForCapturedLead(')) bad.push('a claim opens no deal on the pipeline')
if (!concierge.includes("type: 'crm_event_claim'")) bad.push('the team gets no bell for a claim')
if (!concierge.includes('enqueueEmail(')) bad.push('the team gets no email for a claim')
// LIVE-3027 (owner 2026-12-02): the call link is now Daniel's /walkthrough page, which books that one service only.
const walkthrough = read('components/frequency/site/pages/funnel/frequency-walkthrough.tsx')
const oneService = /\/book\?service=\$\{CREATOR_CALL_SERVICE_ID\}/.test(call)
  || (/CREATOR_CALL_PATH = '\/walkthrough'/.test(call) && /only=\{\{ serviceId: CREATOR_CALL_SERVICE_ID/.test(walkthrough))
if (!oneService) bad.push('the call link does not open one booking service')
const callBlocks = page.split("claimed === '1' && isHost").slice(1)
if (callBlocks.length < 2) bad.push('both event templates must branch on a fresh claim')
for (const b of callBlocks) if (!b.slice(0, 1400).includes('href={CREATOR_CALL_URL}')) bad.push('a claimed-event panel offers no call button')

if (bad.length) {
  console.error('LIVE-2651: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-2651: claim opens a lead and deal, tells the team, and offers the creator call')
