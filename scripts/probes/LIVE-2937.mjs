// LIVE-2937: Enroll from Deals. In the Frequency Space's automation console a person loads the lead-stage
// Deals that fit a personal founder sequence, reads and edits each person's line and filled first email,
// holds anyone not ready, and enrolls only the approved rows with personal_line and context. Nothing sends
// from the screen: the personal drip runner sends later.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const core = read('lib/crm/deal-enroll-core.ts')
const io = read('lib/crm/deal-enroll.ts')
const enroll = read('lib/spaces/drip-enroll.ts')
const impl = read('lib/spaces/automation.ts')
const actions = read('lib/spaces/automation-actions.ts')
const ui = read('components/spaces/automation/deal-enroll-queue.tsx')
const body = read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')
const fails = []
const need = (ok, msg) => { if (!ok) fails.push(msg) }

need(/export function screenDeal\(/.test(core), 'no pure candidate screen')
for (const r of ['not_lead', 'no_email', 'unsubscribed', 'enrolled', 'claimed', 'other_sequence']) {
  need(core.includes(`'${r}'`), `the screen does not skip ${r}`)
}
need(/founderSequenceForSource\(f\.source, \{ title: f\.title, notes: f\.notes \}\)/.test(core), 'the sequence pick does not read the Deal title and notes (venues)')
need(/export function holdReason\(/.test(core) && core.includes("'no_line'") && core.includes("'no_event'"), 'no hold-back rule for a missing line or listed event')
need(core.includes("'money_words'") && /founding/.test(core), 'a line with money words is not held')
need(/ctx\.first_name/.test(core) && /ctx\.event_name/.test(core) && /ctx\.claim_link = claimLinkFor/.test(core), 'the context does not carry first_name, event_name and claim_link')

need(/row\.personal_line = /.test(enroll) && /row\.context = /.test(enroll), 'bulk enroll does not write personal_line and context')
need(/enrollContactsInSequence\(spaceId, sequenceId, recipients\)/.test(io), 'the Deal enroll does not go through enrollContactsInSequence')
need(/personal sequences only/.test(io) && /Turn the sequence on before enrolling/.test(io), 'enroll does not refuse an off or non-personal sequence')
need(!/startConversationMessage|sendSpaceEmail|sendEmail\(/.test(io), 'the Deal enroll module sends email')

for (const fn of ['dealEnrollQueue', 'enrollDealsInSequence', 'dealLineWithVera']) {
  const start = impl.indexOf(`export async function ${fn}(`)
  need(start >= 0 && impl.slice(start, start + 600).includes('requireAutomationEditor(spaceId)'), `${fn} is not gated like Start`)
}
for (const fn of ['loadDealEnrollQueue', 'enrollDealsInSequence', 'writeDealLineWithVera']) {
  need(actions.includes(`export async function ${fn}(`), `no ${fn} server action`)
}
need(/Enroll \$\{ready\.length\}/.test(ui) && /fillDripMergeFields/.test(ui) && /Ask Vera/.test(ui), 'the review queue lacks the line, preview or Enroll N button')
need(/<DealEnrollQueue/.test(body) && /CREATOR_CALL_SPACE_SLUG/.test(body), 'the queue is not mounted in the Frequency automation console')

if (fails.length) { console.error('LIVE-2937 FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('LIVE-2937 ok: Deals enroll into a founder sequence only after review, with their line and context; nothing sends here.')
