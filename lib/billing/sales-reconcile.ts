// A PAID SALE IS NEVER LEFT UNRECORDED (LIVE-2564).
//
// A ticket, a donation or a shop order settles in two places today: the Stripe webhook, and the
// buyer's own return to the success page. If the webhook delivery fails and the buyer closes the
// tab, the card is charged and the row stays `pending`: no ticket, no order, nothing in the Space's
// Orders tab, and nobody is told.
//
// This pass is the third door. It reads every sale still `pending` behind a Checkout session, old
// enough that the first two doors have had their turn, and asks Stripe about that session through
// the SAME settle function the success page uses. A paid session settles (ticket issued, receipt
// sent, seller told, exactly as if the webhook had landed); an unpaid one is left alone for its
// expiry event to release. The settle functions are idempotent, so racing the webhook is safe.
//
// EVERY REPAIR IS LOGGED AS A WARNING. A repair means a webhook was lost, and a recovery that
// nobody can see is how the lost webhook stays lost.
//
// Bounded (rows per kind, and the caller's clock). It moves no money. Server-only. No em or en dashes.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { recordTicketFromSessionId } from '@/lib/billing/tickets'
import { recordSpaceDonationFromSessionId } from '@/lib/billing/space-donation-checkout'
import { recordCommerceOrderFromSessionId } from '@/lib/commerce/checkout'
import { log, briefError } from '@/lib/log'

type SaleKind = 'ticket' | 'donation' | 'order'

/** Younger than this, the webhook and the success page are still expected to settle it. */
export const RECONCILE_MIN_AGE_MS = 20 * 60_000
/** Older than this, the Checkout session has expired (24 hours) and its expiry event released it. */
export const RECONCILE_MAX_AGE_MS = 48 * 60 * 60_000

const SOURCES: { kind: SaleKind; table: string; settle: (sessionId: string) => Promise<boolean> }[] = [
  { kind: 'ticket', table: 'event_tickets', settle: async (id) => (await recordTicketFromSessionId(id)) != null },
  { kind: 'donation', table: 'space_donations', settle: async (id) => (await recordSpaceDonationFromSessionId(id)) != null },
  { kind: 'order', table: 'commerce_orders', settle: (id) => recordCommerceOrderFromSessionId(id) },
]

interface SalesReconcileResult {
  /** Pending sessions asked about this pass. */
  checked: number
  /** Sessions Stripe says were paid and that settled here, by kind. */
  repaired: Record<SaleKind, number>
  /** Sessions whose settle threw; they stay pending and are asked about again next pass. */
  failed: number
  /** Kinds whose pending rows could not be read. */
  unreadable: SaleKind[]
}

/** Settle every paid sale the webhook and the success page both missed. Never throws. */
export async function reconcilePendingSales(opts: { limit?: number; exhausted?: () => boolean; now?: number } = {}): Promise<SalesReconcileResult> {
  const limit = Math.max(1, Math.min(100, opts.limit ?? 25))
  const exhausted = opts.exhausted ?? (() => false)
  const now = opts.now ?? Date.now()
  const result: SalesReconcileResult = { checked: 0, repaired: { ticket: 0, donation: 0, order: 0 }, failed: 0, unreadable: [] }
  const admin: SupabaseClient = createAdminClient()

  for (const source of SOURCES) {
    if (exhausted()) break
    const { data, error } = await admin
      .from(source.table)
      .select('stripe_checkout_session_id')
      .eq('status', 'pending')
      .not('stripe_checkout_session_id', 'is', null)
      .gte('created_at', new Date(now - RECONCILE_MAX_AGE_MS).toISOString())
      .lte('created_at', new Date(now - RECONCILE_MIN_AGE_MS).toISOString())
      .order('created_at', { ascending: true })
      .limit(limit)
    if (error) {
      result.unreadable.push(source.kind)
      log.error('sales.reconcile.unreadable', { kind: source.kind, error: error.message })
      continue
    }
    const sessions = [
      ...new Set(((data ?? []) as { stripe_checkout_session_id: string | null }[]).map((r) => r.stripe_checkout_session_id).filter((s): s is string => Boolean(s))),
    ]
    for (const sessionId of sessions) {
      if (exhausted()) break
      result.checked += 1
      try {
        if (await source.settle(sessionId)) {
          result.repaired[source.kind] += 1
          log.warn('sales.reconcile.repaired', { kind: source.kind, sessionId, note: 'paid in Stripe, pending here: the webhook and the success page both missed it' })
        }
      } catch (err) {
        result.failed += 1
        log.error('sales.reconcile.settle_failed', { kind: source.kind, sessionId, error: briefError(err) })
      }
    }
  }
  return result
}
