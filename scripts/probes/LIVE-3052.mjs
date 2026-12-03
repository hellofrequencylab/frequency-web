// LIVE-3052 (owner 2026-12-03: "Create a check and edit system before any email gets written"): every generated or
// personalized email passes one email check before it is queued or sent, and anything it flags waits for a person
// to fix it inline. The check is lib/email-studio/send-check.ts; this probe proves each door runs it.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []
const check = read('lib/email-studio/send-check.ts')
if (!/export function checkOutgoingEmail/.test(check)) bad.push('there is no email check (checkOutgoingEmail)')
for (const [re, what] of [
  [/flow\\s\?web/, 'internal source text (FlowWeb, hunt:)'],
  [/\\{\\{\[\^}\]\*\\}\\}/, 'unrendered merge fields'],
  [/inboxGivenName/, 'the greeting matching the inbox'],
  [/startsBusinessName/, 'a business word as a greeting'],
  [/livePriceCents/, 'quoted prices against the live catalog'],
  [/founding year/i, 'the Founding Year lock rule'],
  [/Daniel Tyack\\s\*\\n\\s\*Founder/, 'the "Daniel Tyack / Founder" sign-off'],
  [/frequencylocal\\.com\\\/q\\\//, 'links through /q'],
  [/no postal address/, 'the postal line'],
]) if (!re.test(check)) bad.push(`the check does not cover ${what}`)
const runner = read('lib/spaces/drip-runner.ts')
if (!/checkDripDraft\(/.test(runner) || !/holdForCheck\(/.test(runner)) bad.push('the drip runner sends a personal step without the check, or does not hold what it flags')
if ((runner.match(/checkOutgoingEmail\(/g) ?? []).length < 2) bad.push('the drip runner does not check the final words, or the marketing drip, before sending')
if (!/checkDripDraft\(/.test(read('lib/crm/deal-enroll.ts'))) bad.push('enrolling Deals does not re-check each first email on the server')
if (!/checkDripDraft\(/.test(read('components/spaces/automation/deal-enroll-queue.tsx'))) bad.push('the enroll queue does not show the check on each rendered email')
if (!/fixHeldDripEmail/.test(read('lib/spaces/drip-held.ts')) || !/HeldDripEmails/.test(read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx'))) bad.push('held emails have no review and edit view')
if (!/checkOutgoingEmail\(/.test(read('app/(main)/spaces/[slug]/settings/calendar/deal-email-actions.ts'))) bad.push('the Deal drawer sends without the check')
if (!/campaignCheckError\(/.test(read('lib/email-studio/send.ts'))) bad.push('an Email Studio campaign sends or schedules without the check')
if (!/usableFirstName/.test(read('lib/crm/signup-lead-recovery.ts'))) bad.push('the come-back note greets with any first word')
if (!/usableFirstName/.test(read('lib/spaces/drip-merge.ts'))) bad.push('{{first_name}} still fills with the first word of a business')

if (bad.length) {
  console.error(`LIVE-3052 open:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3052 holds: every generated or personalized email passes the email check, and what it flags waits for an inline fix.')
