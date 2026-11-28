// THE PLAN A /pricing BUTTON NAMED, CARRIED TO THE END OF THE LAUNCH (SCAN-1362), the pure half. The plan cards link to
// /spaces/new?plan=<id>. A Space is always born free; the plan is a HINT that only decides where the owner is sent once
// their Space exists: its billing page, opened on that plan. It used to be dropped at the first hop, signed in or out,
// so someone who clicked Business finished on a free Space with no prompt to buy.
//
// The carrier is one short cookie, written at the two doors that see the query (/launch/start for a member, the
// builder's hand-over for a visitor) and read when the launch makes the Space (lib/launch/actions.ts), which keeps it
// on the Space as `preferences.planIntent` (lib/spaces/provision.ts). PURE and client-safe.

import { WIZARD_PLAN_COPY, parsePlanHint, planWantsBilling, setupFinishFor, type WizardPlan } from '@/lib/spaces/create-wizard'

export const PLAN_INTENT_COOKIE = 'fq_plan_intent'
/** Thirty days, the same as the launch hold it travels beside (lib/launch/pending.ts). */
export const PLAN_INTENT_MAX_AGE = 60 * 60 * 24 * 30

/** A paid plan a door named, or null for free, missing or unknown. Total. */
export function paidPlanHint(raw: unknown): Exclude<WizardPlan, 'free'> | null {
  const one = Array.isArray(raw) ? raw[0] : raw
  if (typeof one !== 'string' || !planWantsBilling(one)) return null
  return parsePlanHint(one) as Exclude<WizardPlan, 'free'>
}

/** Where a launched Space's owner finishes the plan they clicked: its billing page on that plan, with the plan's name, or
 *  null when they named none or the Space is already on a paid plan. Total. */
export function planIntentFinish(space: { slug: string; plan?: string | null; preferences?: unknown } | null): { label: string; href: string } | null {
  if (!space) return null
  if (space.plan && space.plan !== 'free') return null
  const prefs = space.preferences && typeof space.preferences === 'object' ? (space.preferences as { planIntent?: unknown }) : {}
  const plan = paidPlanHint(prefs.planIntent)
  return plan ? { label: WIZARD_PLAN_COPY[plan].label, href: setupFinishFor(space.slug, plan, '') } : null
}
