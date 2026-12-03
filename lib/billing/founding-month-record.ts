import 'server-only'

// THE MONTHLY FOUNDING BUSINESS ON THE FOUNDER ROW (LIVE-2952; the rules are in ./founding-month.ts).
//
// Three moments, each from the webhook (and the claim also from the on-page settle):
//   1. CLAIM: a completed monthly Founding Business checkout holds a Founder seat. The row is 'reserved'
//      (not a Founding Business yet: no badge, no fee perk) and carries `meta.founding_month`.
//   2. FIRST PAYMENT: the first paid invoice on that subscription (February 1, 2027 or later) makes the row
//      'active' and writes the same `meta.founding_year` record a Founding Year carries, so the fee perk,
//      the badge read it with no second path. It locks NO price (owner card 2026-12-03): only a paid Founding
//      Year locks one. The seat is kept for good from here.
//   3. CANCEL BEFORE PAYING: the subscription ends with nothing paid. The seat goes back (owner card
//      2026-12-02): `founding_month.released_at` is set and the row lapses. A row that paid is left to the
//      ordinary lapse, which keeps the badge.
// Each is idempotent and NEVER THROWS.

import type Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { isRecognitionRevoked } from '@/lib/founding/lifecycle'
import { FOUNDING_YEAR } from './founding-year'
import { isFoundingMonthMetadata, type FoundingMonthClaim } from './founding-month'

type Row = Record<string, unknown>
type Db = {
  from(t: string): {
    select(c: string): { eq(c: string, v: unknown): { maybeSingle(): Promise<{ data: Row | null; error: unknown }> } }
    update(v: Row): { eq(c: string, v: unknown): Promise<{ error: unknown }> }
    insert(v: Row): Promise<{ error: unknown }>
  }
}

const idOf = (x: string | { id: string } | null | undefined): string | null => (typeof x === 'string' ? x : (x?.id ?? null))

async function founderRow(db: Db, spaceId: string): Promise<{ row: Row | null; ok: boolean }> {
  const { data, error } = await db.from('founding_members').select('id, status, locked_rate_cents, charged_at, meta').eq('space_id', spaceId).maybeSingle()
  return { row: data, ok: !error }
}

/** 1. CLAIM. A completed monthly Founding Business checkout holds a seat. True when recorded (now or already). */
export async function recordFoundingMonthFromSession(s: Stripe.Checkout.Session): Promise<boolean> {
  try {
    const meta = (s.metadata ?? {}) as Record<string, string>
    if (meta.kind !== 'space_plan' || meta.plan !== 'business' || !isFoundingMonthMetadata(meta)) return false
    if (s.status !== 'complete') return false
    const spaceId = meta.space_id || s.client_reference_id || null
    if (!spaceId) return false
    const db = createAdminClient() as unknown as Db
    const { row, ok } = await founderRow(db, spaceId)
    if (!ok) {
      console.error('[founding-month] founder row unreadable; claim NOT recorded', { spaceId, sessionId: s.id })
      return false
    }
    const oldMeta = ((row?.meta ?? {}) as Row) || {}
    const prior = oldMeta.founding_month as FoundingMonthClaim | undefined
    if (prior?.session_id === s.id) return true
    // A Space that already holds a seat (a Founding Year, or an earlier live claim) keeps it as it is.
    if (oldMeta.founding_year || (prior && !prior.released_at)) return true
    if (isRecognitionRevoked(oldMeta)) return false
    const claim: FoundingMonthClaim = {
      plan: 'business',
      session_id: s.id,
      subscription_id: idOf(s.subscription as string | { id: string } | null),
      claimed_at: new Date((s.created ?? Math.floor(Date.now() / 1000)) * 1000).toISOString(),
    }
    const write: Row = {
      kind: 'business',
      // An existing active row (a member founder turned owner, say) is never stepped down to reserved.
      status: row?.status === 'active' ? 'active' : 'reserved',
      // No locked rate for a monthly claim (owner card 2026-12-03, "Stop the monthly lock"): only a paid Founding Year
      // locks one. A rate the row already holds (a Founding Year bought before) is kept as it is.
      locked_rate_cents: typeof row?.locked_rate_cents === 'number' && row.locked_rate_cents > 0 ? row.locked_rate_cents : null,
      meta: { ...oldMeta, founding_month: claim },
      updated_at: new Date().toISOString(),
    }
    const { error } = row?.id
      ? await db.from('founding_members').update(write).eq('id', row.id)
      : await db.from('founding_members').insert({ ...write, space_id: spaceId, profile_id: null, card_on_file: true })
    if (error) {
      console.error('[founding-month] claim write failed', { spaceId, sessionId: s.id })
      return false
    }
    return true
  } catch (err) {
    console.error('[founding-month] claim failed:', err)
    return false
  }
}

/** 2. FIRST PAYMENT. The first paid invoice on a monthly Founding Business makes the Founder real. */
export async function activateFoundingMonthFromInvoice(invoice: Stripe.Invoice): Promise<boolean> {
  try {
    if ((invoice.amount_paid ?? 0) <= 0) return false
    const details = invoice.parent?.subscription_details
    const meta = (details?.metadata ?? {}) as Record<string, string>
    if (meta.kind !== 'space_plan' || meta.plan !== 'business' || !isFoundingMonthMetadata(meta) || !meta.space_id) return false
    const db = createAdminClient() as unknown as Db
    const { row, ok } = await founderRow(db, meta.space_id)
    if (!ok || !row?.id) return false
    const oldMeta = ((row.meta ?? {}) as Row) || {}
    if (oldMeta.founding_year) return true // already a Founder (this invoice is a renewal, or a redelivery)
    const claim = oldMeta.founding_month as FoundingMonthClaim | undefined
    // A released claim stays released; a revoked one is never revived by an invoice.
    if (!claim || claim.released_at || isRecognitionRevoked(oldMeta)) return false
    const paidAt = new Date((invoice.status_transitions?.paid_at ?? invoice.created ?? Math.floor(Date.now() / 1000)) * 1000).toISOString()
    const { error } = await db
      .from('founding_members')
      .update({
        status: 'active',
        charged_at: (row.charged_at as string | null) ?? paidAt,
        meta: {
          ...oldMeta,
          founding_year: {
            plan: 'business',
            paid_cents: invoice.amount_paid,
            method: 'card',
            session_id: claim.session_id,
            paid_at: paidAt,
            year_starts: FOUNDING_YEAR.yearStartsAt,
            year_ends: FOUNDING_YEAR.yearEndsAt,
            billing: 'monthly',
          },
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', row.id)
    if (error) {
      console.error('[founding-month] activation write failed', { spaceId: meta.space_id, invoice: invoice.id })
      return false
    }
    return true
  } catch (err) {
    console.error('[founding-month] activation failed:', err)
    return false
  }
}

/** 3. CANCEL BEFORE PAYING. The seat goes back (owner card 2026-12-02). A Founder who paid is untouched. */
export async function releaseFoundingMonthOnCancel(sub: Stripe.Subscription): Promise<boolean> {
  try {
    const meta = (sub.metadata ?? {}) as Record<string, string>
    if (meta.kind !== 'space_plan' || !isFoundingMonthMetadata(meta) || !meta.space_id) return false
    const db = createAdminClient() as unknown as Db
    const { row, ok } = await founderRow(db, meta.space_id)
    if (!ok || !row?.id) return false
    const oldMeta = ((row.meta ?? {}) as Row) || {}
    const claim = oldMeta.founding_month as FoundingMonthClaim | undefined
    if (!claim || claim.released_at || oldMeta.founding_year) return false
    if (claim.subscription_id && claim.subscription_id !== sub.id) return false
    const now = new Date().toISOString()
    const { error } = await db
      .from('founding_members')
      .update({ status: 'lapsed', meta: { ...oldMeta, founding_month: { ...claim, released_at: now } }, updated_at: now })
      .eq('id', row.id)
    if (error) {
      console.error('[founding-month] release write failed', { spaceId: meta.space_id, sub: sub.id })
      return false
    }
    return true
  } catch (err) {
    console.error('[founding-month] release failed:', err)
    return false
  }
}
