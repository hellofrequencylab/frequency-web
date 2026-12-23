// A Space plan payment that failed (LIVE-4633). The plan stays on while Stripe retries the card: one email per
// unpaid invoice, however many times Stripe reports it. When the last retry fails the plan ends, and one more
// email says so (LIVE-4673). Best effort: a missed notice must never fail the webhook that applied the plan state.
import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { emailButton, emailShell, enqueueEmail, EMAIL_P, escapeHtml, type EmailPayload } from '@/lib/email'
import { asSpacePlan, SPACE_PLAN_LABEL } from '@/lib/pricing/plans'
import { palette } from '@/lib/theme/palette'
import { spacePlanOwner } from './trial-ending-notify'

export function buildPlanPaymentFailedEmail(parts: {
  to: string
  planLabel: string
  spaceName: string
  greetingName: string | null
  billingUrl: string
}): EmailPayload {
  const greeting = parts.greetingName ? `Hi ${parts.greetingName},` : 'Hi,'
  const body = [
    `The last payment for ${parts.planLabel} on ${parts.spaceName} did not go through.`,
    `Your plan is still on for now. Open plan and billing and choose Manage subscription to update your card, so ${parts.spaceName} keeps its plan.`,
  ]
  const why = `You are receiving this because you run ${parts.spaceName} on Frequency.`
  const html = emailShell(
    [greeting, ...body].map((p) => `<p data-fq="fq-p" style="${EMAIL_P}color:${palette.text};">${escapeHtml(p)}</p>`)
      .concat(emailButton('Update your card', parts.billingUrl)).join('\n'),
    { text: escapeHtml(why), unsubscribe: false },
    { preheader: 'Your plan is still on for now. Update your card to keep it.' },
  )
  const text = `${greeting}\n\n${body.join('\n\n')}\n\nUpdate your card: ${parts.billingUrl}\n\n${why}\n`
  return { to: parts.to, subject: `Your ${parts.planLabel} payment did not go through`, html, text }
}

/** The last retry failed and the Space is on the free plan (LIVE-4673). */
export function buildPlanEndedUnpaidEmail(parts: Parameters<typeof buildPlanPaymentFailedEmail>[0]): EmailPayload {
  const greeting = parts.greetingName ? `Hi ${parts.greetingName},` : 'Hi,'
  const body = [
    `We tried your card several times and the payment for ${parts.planLabel} did not go through, so ${parts.spaceName} is now a free Space.`,
    'Nothing you made was deleted.',
    `To bring ${parts.planLabel} back, open plan and billing, choose Manage subscription, update your card and pay the open invoice.`,
  ]
  const why = `You are receiving this because you run ${parts.spaceName} on Frequency.`
  const html = emailShell(
    [greeting, ...body].map((p) => `<p data-fq="fq-p" style="${EMAIL_P}color:${palette.text};">${escapeHtml(p)}</p>`)
      .concat(emailButton('Open plan and billing', parts.billingUrl)).join('\n'),
    { text: escapeHtml(why), unsubscribe: false },
    { preheader: 'Pay the open invoice to bring your plan back.' },
  )
  const text = `${greeting}\n\n${body.join('\n\n')}\n\nOpen plan and billing: ${parts.billingUrl}\n\n${why}\n`
  return { to: parts.to, subject: `${parts.spaceName} is now a free Space`, html, text }
}

/** Tell the owner, once per unpaid invoice while Stripe retries, and once when it stops. False when there was nothing to say or nobody to tell. */
export async function notifyPlanPaymentFailed(sub: Stripe.Subscription, admin: SupabaseClient): Promise<boolean> {
  const spaceId = sub.metadata?.space_id
  if (!spaceId || (sub.status !== 'past_due' && sub.status !== 'unpaid')) return false
  const ended = sub.status === 'unpaid'
  const build = ended ? buildPlanEndedUnpaidEmail : buildPlanPaymentFailedEmail
  try {
    const owner = await spacePlanOwner(spaceId, admin)
    if (!owner) return false
    const invoice = typeof sub.latest_invoice === 'string' ? sub.latest_invoice : sub.latest_invoice?.id ?? 'none'
    const { enqueued } = await enqueueEmail(
      build({ ...owner, planLabel: SPACE_PLAN_LABEL[asSpacePlan(sub.metadata?.plan)] }),
      { dedupeKey: `${ended ? 'space_plan_ended' : 'space_plan_failed'}:${sub.id}:${invoice}` },
    )
    return enqueued
  } catch (e) {
    console.error('[plan-payment-failed]', spaceId, e)
    return false
  }
}
