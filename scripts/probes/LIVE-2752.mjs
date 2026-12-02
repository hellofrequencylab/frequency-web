// LIVE-2752: a Deal project's drawer can email the person on the deal, with a Vera draft to start from.
// Owner ask 2026-12-02: "draft an email to the person from the deal, directly from Project management.
// Have a Vera option that writes a well targeted email." Fails on the tree before: the drawer's Deal
// section had no email at all. Checks the consequences that matter: the composer is on the deal section,
// Vera only drafts (no send in the AI module), the send goes through the Space's consent-checked
// conversation path, and a sent email is logged on the deal and moves it forward to Contacted.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const dir = 'app/(main)/spaces/[slug]/settings/calendar/'
const bad = []

const section = read(dir + 'project-deal-section.tsx')
if (!/<DealEmailComposer\b/.test(section)) bad.push('the project drawer Deal section has no Draft email composer')

const composer = read(dir + 'deal-email-composer.tsx')
if (!/data-deal-email/.test(composer) || !/sendDealEmail\(/.test(composer)) bad.push('the deal has no message box that sends')
if (!/Write with Vera/.test(composer)) bad.push('the composer has no "Write with Vera" option')

const ai = read('lib/ai/deal-email.ts')
if (!/accounting: \{ feature: FEATURE/.test(ai)) bad.push('Vera\'s deal email call carries no usage accounting')
if (/startSpaceConversationAction|enqueueEmail|startConversationMessage|sendEmail/.test(ai)) bad.push('the Vera module can send; Vera drafts only')
if (!/'deal-email':/.test(read('lib/ai/budget.ts'))) bad.push('deal-email has no daily budget cap')

const actions = read(dir + 'deal-email-actions.ts')
if (!/resolveStageManagerAccess\(slug\)/.test(actions)) bad.push('the deal email actions skip the deal gate')
if (!/startSpaceConversationAction\(slug/.test(actions)) bad.push('sendDealEmail does not use the Space conversation path (consent, suppression, mute)')
if (!/recordDealEmailSent\(/.test(actions)) bad.push('a sent deal email is not logged')

const log = read('lib/crm/deal-email.ts')
if (!/kind: 'email'/.test(log)) bad.push('a sent email leaves no email line on the deal timeline')
if (!/pickCreatorStage\(list, 'contacted'\)/.test(log) || !/movesForward\(/.test(log)) bad.push('a sent email does not move the deal forward to Contacted')
if (!/emailInNotes\(/.test(log)) bad.push('a card lead with its email only in the notes gets no recipient')

if (!existsSync('lib/ai/deal-email-core.test.ts')) bad.push('the prompt and parse have no test')

if (bad.length) {
  console.error(bad.map((b) => `✗ ${b}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-2752: Draft email with a Vera option on Deal projects; human sends through the consent path; logged and moved to Contacted')
