import 'server-only'

// RECORD A PAID FOUNDING YEAR ON THE SPACE'S FOUNDER ROW (LIVE-2541).
//
// The Founding Year checkout (space-plan-checkout.ts) charges the whole year today and holds the plan's
// yearly price until February 1, 2028, so Stripe files the subscription as `trialing`. The ordinary
// founder grant (foundingPaymentSignal) refuses a trialing subscription on purpose: a free trial is not a
// payment. A Founding Year is the opposite case, money moved on day one, so it is recorded here from the
// PAID CHECKOUT SESSION, which is the proof: `payment_status === 'paid'` and a non-zero `amount_total`.
//
// Called from both webhook paths (`completed` and `async_payment_succeeded`, via the one recorder list) and
// from the on-page settle. Idempotent per session id: a redelivery or the second path changes nothing.
// NEVER THROWS: a badge write must not bounce a settled payment back into a Stripe retry loop.

import type Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { asFoundingYearPlan, FOUNDING_YEAR, isFoundingYearMetadata } from './founding-year'
import { isRecognitionRevoked } from '@/lib/founding/lifecycle'
import { BOC_JOURNEY_SLUG, bocBonusLive } from '@/lib/courses/boc-offer'
import { BOC_CREDIT_METADATA_KEY } from '@/lib/courses/boc-credit'

type Row = Record<string, unknown>

/** The Founding Year facts kept on `founding_members.meta.founding_year`. Read back by the Founder seat
 *  count and the finder's fee perk (LIVE-2542, LIVE-2543). */
interface FoundingYearMeta {
  plan: 'business' | 'collective'
  paid_cents: number
  method: 'card' | 'cash'
  session_id: string | null
  paid_at: string
  year_starts: string
  year_ends: string
  /** The course order this Year was credited from (lib/courses/boc-credit.ts), so it is never credited twice. */
  boc_credit_order?: string
}

/** Record a paid Founding Year for the Space a session bought it for. True when the session is a paid
 *  Founding Year (recorded now or already). Fail-quiet. */
export async function recordFoundingYearFromSession(s: Stripe.Checkout.Session): Promise<boolean> {
  try {
    const meta = (s.metadata ?? {}) as Record<string, string>
    if (meta.kind !== 'space_plan' || !isFoundingYearMetadata(meta)) return false
    if (s.payment_status !== 'paid' || typeof s.amount_total !== 'number' || s.amount_total <= 0) return false
    const plan = asFoundingYearPlan(meta.plan)
    const spaceId = meta.space_id || s.client_reference_id || null
    if (!plan || !spaceId) return false

    const db = createAdminClient() as unknown as {
      from(t: string): {
        select(c: string): { eq(c: string, v: unknown): { maybeSingle(): Promise<{ data: Row | null; error: unknown }> } }
        update(v: Row): { eq(c: string, v: unknown): Promise<{ error: unknown }> }
        insert(v: Row): Promise<{ error: unknown }>
      }
    }
    const { data: existing, error: readErr } = await db
      .from('founding_members')
      .select('id, status, locked_rate_cents, charged_at, meta')
      .eq('space_id', spaceId)
      .maybeSingle()
    if (readErr) {
      console.error('[founding-year] founder row unreadable; Founding Year NOT recorded', { spaceId, sessionId: s.id })
      return false
    }

    const paidAt = new Date((s.created ?? Math.floor(Date.now() / 1000)) * 1000).toISOString()
    const record: FoundingYearMeta = {
      plan,
      paid_cents: s.amount_total,
      method: 'card',
      session_id: s.id,
      paid_at: paidAt,
      year_starts: FOUNDING_YEAR.yearStartsAt,
      year_ends: FOUNDING_YEAR.yearEndsAt,
      ...(meta[BOC_CREDIT_METADATA_KEY] ? { boc_credit_order: meta[BOC_CREDIT_METADATA_KEY] } : {}),
    }
    const oldMeta = ((existing?.meta ?? {}) as Row) || {}
    const prior = oldMeta.founding_year as Partial<FoundingYearMeta> | undefined
    if (prior?.session_id === s.id) {
      // Already recorded. The course seat is still offered, so a first attempt that failed is retried here.
      await enrolFoundingYearInBoc(spaceId, prior.paid_at ?? paidAt)
      return true
    }
    // REVOKED IS STICKY (LIVE-2740): a Space whose Founding Year was fully refunded or lost to a
    // chargeback is not made active again by a redelivered session. An operator restores it by hand.
    if (isRecognitionRevoked(oldMeta)) return false

    const write: Row = {
      kind: 'business',
      status: 'active',
      charged_at: (existing?.charged_at as string | null) ?? paidAt,
      locked_rate_cents:
        typeof existing?.locked_rate_cents === 'number' && existing.locked_rate_cents > 0
          ? existing.locked_rate_cents
          : FOUNDING_YEAR.monthlyRateCents[plan],
      // A Space that already holds a Founding Year keeps its first one (and so its seat order).
      meta: { ...oldMeta, founding_year: prior?.paid_at ? prior : record },
      updated_at: new Date().toISOString(),
    }
    const { error } = existing?.id
      ? await db.from('founding_members').update(write).eq('id', existing.id)
      : await db.from('founding_members').insert({ ...write, space_id: spaceId, profile_id: null, card_on_file: true })
    if (error) {
      console.error('[founding-year] founder row write failed; Founding Year NOT recorded', { spaceId, sessionId: s.id })
      return false
    }
    await enrolFoundingYearInBoc(spaceId, prior?.paid_at ?? paidAt)
    return true
  } catch (err) {
    console.error('[founding-year] record failed:', err)
    return false
  }
}

/** THE COURSE COMES WITH COLLECTIVE TOO (owner card 2026-12-16, "Included; monthly Business pays $398"). The Business
 *  of Community is included with any Founding Year AND with Collective, so a paid Collective checkout (monthly or a
 *  yearly that is not a Founding Year) seats the Space owner the same way, while the course bonus is open. Monthly
 *  Business gets no seat: it is $0 until February 1, so a free seat there could be taken and the plan cancelled before
 *  the first charge. Only a session that actually took money counts (a trial session never does). NEVER THROWS. */
export async function recordCollectiveCourseSeatFromSession(s: Stripe.Checkout.Session): Promise<void> {
  try {
    const meta = (s.metadata ?? {}) as Record<string, string>
    if (meta.kind !== 'space_plan' || isFoundingYearMetadata(meta)) return
    if (meta.plan !== 'collective' && meta.plan !== 'nonprofit_collective') return
    if (s.payment_status !== 'paid' || typeof s.amount_total !== 'number' || s.amount_total <= 0) return
    const spaceId = meta.space_id || s.client_reference_id || null
    if (!spaceId) return
    await enrolFoundingYearInBoc(spaceId, new Date().toISOString())
  } catch (err) {
    console.error('[founding-year] collective course seat failed:', err)
  }
}

/** THE SAME SEAT WHEN A TRIAL'S FIRST PAYMENT CLEARS (owner 2026-12-16, LIVE-4142). Every Collective checkout that is
 *  not a Founding Year starts with the Space plan trial and charges $0, so the session recorder above never seats it.
 *  A paid invoice on a Collective (or Non Profit Collective) subscription seats the Space owner instead, judged by the
 *  time the invoice was paid, so a trial that converts while the course bonus is open gets the course and one that
 *  converts after January 31 does not. A renewal or a redelivery finds the seat already taken (idempotent). Founding
 *  Year subscriptions are seated from their session and are skipped here. NEVER THROWS. */
export async function recordCollectiveCourseSeatFromInvoice(invoice: Stripe.Invoice): Promise<void> {
  try {
    if ((invoice.amount_paid ?? 0) <= 0) return
    const meta = (invoice.parent?.subscription_details?.metadata ?? {}) as Record<string, string>
    if (meta.kind !== 'space_plan' || isFoundingYearMetadata(meta)) return
    if (meta.plan !== 'collective' && meta.plan !== 'nonprofit_collective') return
    if (!meta.space_id) return
    const paidAt = new Date((invoice.status_transitions?.paid_at ?? invoice.created ?? Math.floor(Date.now() / 1000)) * 1000).toISOString()
    await enrolFoundingYearInBoc(meta.space_id, paidAt)
  } catch (err) {
    console.error('[founding-year] collective course seat (invoice) failed:', err)
  }
}

/** THE COURSE COMES WITH IT (LIVE-3254). A Founding Year paid by December 31 includes The Business of
 *  Community (lib/courses/boc-offer.ts); paid in January it includes the recordings and a seat in the next live run
 *  (owner card 2026-12-11, "Founding Year, two stages"), so a January buyer is seated the same way. Since LIVE-3253 the course is a paid Journey, so its free door is
 *  closed and nobody can join it by hand: the Space owner is enrolled here, at no charge, the moment the
 *  Founding Year is recorded. Paid after the bonus window, nothing happens. Idempotent (one solo seat per
 *  person, journey_enrollments_solo_uq) and NEVER THROWS: a missing seat is logged, never a webhook retry. */
async function enrolFoundingYearInBoc(spaceId: string, paidAt: string): Promise<void> {
  try {
    if (!bocBonusLive(Date.parse(paidAt))) return
    const db = createAdminClient() as unknown as {
      from(t: string): {
        select(c: string): {
          eq(c: string, v: unknown): {
            maybeSingle(): Promise<{ data: Row | null; error: unknown }>
            eq(c: string, v: unknown): { is(c: string, v: null): { maybeSingle(): Promise<{ data: Row | null; error: unknown }> } }
          }
        }
        insert(v: Row): Promise<{ error: unknown }>
      }
    }
    const [{ data: space }, { data: plan }] = await Promise.all([
      db.from('spaces').select('owner_profile_id').eq('id', spaceId).maybeSingle(),
      db.from('journey_plans').select('id').eq('slug', BOC_JOURNEY_SLUG).maybeSingle(),
    ])
    const profileId = (space?.owner_profile_id as string | null | undefined) ?? null
    const planId = (plan?.id as string | undefined) ?? null
    if (!profileId || !planId) {
      console.error('[founding-year] course seat skipped: no owner or no course', { spaceId })
      return
    }
    const { data: seated } = await db
      .from('journey_enrollments')
      .select('id')
      .eq('plan_id', planId)
      .eq('profile_id', profileId)
      .is('run_id', null)
      .maybeSingle()
    if (seated) return
    const { error } = await db.from('journey_enrollments').insert({ plan_id: planId, profile_id: profileId })
    if (error) console.error('[founding-year] course seat write failed', { spaceId, error })
  } catch (err) {
    console.error('[founding-year] course seat failed:', err)
  }
}
