// A PERSONAL DRIP STEP THROUGH THE EMAIL CHECK, BEFORE IT IS QUEUED OR SENT (LIVE-3052). PURE.
//
// The Deals enroll queue and the "held by the email check" list show a person each email the way it will read, and
// let them fix it inline. Both need the same two things, so they live here:
//   - dripStepDraft: the step with every merge field filled EXCEPT the two link fields, which stay {{claim_link}} and
//     {{call_link}}. That is the text a person edits: at send time the runner still turns the links into tagged /q
//     short links (lib/spaces/drip-links.ts), so an edit never hardcodes a raw link.
//   - checkDripDraft: that draft run through checkOutgoingEmail (lib/email-studio/send-check.ts) as it will go out,
//     with a /q placeholder for each link and the friendly way out plus the postal line on the end.
// The runner keeps a person's fixed email on the enrollment's context under dripEditKeys(step); the step's own copy
// is untouched, so one person's fix never changes anyone else's email.

import { checkOutgoingEmail, type EmailCheckResult } from '@/lib/email-studio/send-check'
import { fillDripMergeFields, type DripMergeValues } from '@/lib/spaces/drip-merge'
import { personalEmailBody } from '@/lib/spaces/drip-personal'

const PREVIEW_LINK = 'https://frequencylocal.com/q/preview'
const PREVIEW_UNSUBSCRIBE = 'https://frequencylocal.com/unsubscribe?preview=1'

/** Where one person's fixed email for a step lives on their enrollment's context. */
export function dripEditKeys(stepOrder: number): { subject: string; body: string } {
  const n = Math.max(1, Math.floor(stepOrder))
  return { subject: `edit_subject_${n}`, body: `edit_body_${n}` }
}

/** The step's subject and body as this person will read them, with the person's own fix when there is one. */
export function dripStepTemplate(
  step: { step_order: number; subject: string; body: string },
  context: Record<string, unknown> | null | undefined,
): { subject: string; body: string } {
  const keys = dripEditKeys(step.step_order)
  const ctx = context && typeof context === 'object' ? context : {}
  const subject = typeof ctx[keys.subject] === 'string' && (ctx[keys.subject] as string).trim() ? (ctx[keys.subject] as string) : step.subject
  const body = typeof ctx[keys.body] === 'string' && (ctx[keys.body] as string).trim() ? (ctx[keys.body] as string) : step.body
  return { subject, body }
}

/** Fill every field but the links, which stay tokens for the runner to turn into /q short links. */
export function dripStepDraft(step: { subject: string; body: string }, values: DripMergeValues): { subject: string; body: string } {
  const keep: DripMergeValues = {
    ...values,
    claim_link: values.claim_link ? '{{claim_link}}' : '',
    call_link: values.call_link ? '{{call_link}}' : '',
  }
  return {
    subject: fillDripMergeFields(step.subject, keep, { inline: true }) || step.subject,
    body: fillDripMergeFields(step.body, keep),
  }
}

/** The draft through the email check as it will go out: links as /q placeholders, the way out and postal line on. */
export function checkDripDraft(
  draft: { subject: string; body: string },
  opts: { to?: string | null; fullName?: string | null; orgName?: string | null; venue?: boolean; frequencyVoice: boolean },
): EmailCheckResult {
  const links = (s: string) => s.replace(/\{\{\s*(?:claim_link|call_link)\s*\}\}/g, PREVIEW_LINK)
  return checkOutgoingEmail({
    kind: 'outreach',
    subject: links(draft.subject),
    body: personalEmailBody(links(draft.body), PREVIEW_UNSUBSCRIBE),
    to: opts.to ?? null,
    fullName: opts.fullName ?? null,
    orgName: opts.orgName ?? null,
    venue: !!opts.venue,
    frequencyVoice: opts.frequencyVoice,
  })
}
