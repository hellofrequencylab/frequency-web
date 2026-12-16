// OWN THIS THEME! REFUNDS (LIVE-4231, owner card 2026-12-16: "full refund within 14 days if no site published with it;
// the theme returns to the library"). The operator half: list every sale, say whether each can still be refunded, and
// refund one. Read by /admin/money; the refund runs behind the admin gate in app/(main)/admin/money/theme-sale-actions.ts.
//
// A sale is refundable while it is `sold`, sold no more than REFUND_WINDOW_DAYS ago, and the buyer's live site does not
// wear the theme (spaces.preferences.siteStyle.theme, the published look; a draft in the editor does not count). The
// refund goes to Stripe first under a fixed idempotency key, then the row becomes `refunded`, which takes the theme out
// of sold_site_themes() so every list offers it again.
//
// authz-delegated: refundThemeExclusiveSale runs only behind requireAdmin in its server action.
import 'server-only'
import { revalidatePath } from 'next/cache'
import { stripe } from '@/lib/billing/stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { themePagePath } from '@/lib/themes/library'

const TABLE = 'theme_exclusives'
const REFUND_WINDOW_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

interface SaleRow {
  id: string
  theme_id: string
  space_id: string | null
  status: string
  amount_cents: number
  sold_at: string | null
  refunded_at: string | null
  refund_note: string | null
  stripe_payment_intent_id: string | null
}

interface ThemeSaleLine {
  id: string
  themeId: string
  spaceName: string | null
  spaceSlug: string | null
  status: 'sold' | 'refunded'
  amountCents: number
  soldAt: string
  refundedAt: string | null
  refundNote: string | null
  /** Null when a refund is allowed now, else the plain reason it is not. */
  blocked: string | null
}

const SELECT = 'id, theme_id, space_id, status, amount_cents, sold_at, refunded_at, refund_note, stripe_payment_intent_id'

/** Every refund outcome the Money page can show, by the short code the action puts in the URL. */
export const THEME_REFUND_WORDS = {
  done: 'Refunded in full. The theme is back in the library.',
  confirm: 'Tick the box to confirm the refund.',
  gone: 'That sale was not found.',
  blocked: 'That sale cannot be refunded now; the table says why.',
  stripe_off: 'Stripe is not connected here.',
  stripe_failed: 'Stripe refused the refund. Nothing changed; try again or refund in Stripe.',
  row_failed: 'The money went back, but the record did not update. Tell the team.',
} as const
export type ThemeRefundCode = keyof typeof THEME_REFUND_WORDS

/** Why this sale cannot be refunded now, or null when it can. PURE apart from the clock passed in. */
function refundBlock(row: SaleRow, wearsItLive: boolean, now: number): string | null {
  if (row.status === 'refunded') return 'Already refunded.'
  if (row.status !== 'sold' || !row.sold_at) return 'Not a completed sale.'
  if (now - Date.parse(row.sold_at) > REFUND_WINDOW_DAYS * DAY_MS) return `More than ${REFUND_WINDOW_DAYS} days since the sale.`
  if (wearsItLive) return 'Their published site wears this theme.'
  if (!row.stripe_payment_intent_id) return 'No Stripe payment on record; refund in Stripe by hand.'
  return null
}

async function wearsLive(spaceId: string | null, themeId: string): Promise<boolean> {
  if (!spaceId) return false
  const { data } = await createAdminClient().from('spaces').select('id').eq('id', spaceId).filter('preferences->siteStyle->>theme', 'eq', themeId).limit(1)
  return (data?.length ?? 0) > 0
}

/** Every completed or refunded sale, newest first, with whether it can be refunded now. */
export async function listThemeExclusiveSales(): Promise<ThemeSaleLine[]> {
  const db = createAdminClient()
  const { data, error } = await db.from(TABLE).select(SELECT).in('status', ['sold', 'refunded']).order('sold_at', { ascending: false }).limit(100)
  if (error || !data) return []
  const rows = data as SaleRow[]
  const spaceIds = [...new Set(rows.map((r) => r.space_id).filter((id): id is string => !!id))]
  const spaces = new Map<string, { name: string | null; slug: string | null; theme: string | null }>()
  if (spaceIds.length) {
    const { data: found } = await db.from('spaces').select('id, name, slug, preferences').in('id', spaceIds)
    for (const s of (found ?? []) as { id: string; name: string | null; slug: string | null; preferences: { siteStyle?: { theme?: string } } | null }[]) {
      spaces.set(s.id, { name: s.name, slug: s.slug, theme: s.preferences?.siteStyle?.theme ?? null })
    }
  }
  const now = Date.now()
  return rows
    .filter((r) => r.sold_at)
    .map((r) => {
      const space = r.space_id ? spaces.get(r.space_id) : undefined
      return {
        id: r.id,
        themeId: r.theme_id,
        spaceName: space?.name ?? null,
        spaceSlug: space?.slug ?? null,
        status: r.status === 'refunded' ? 'refunded' : 'sold',
        amountCents: r.amount_cents,
        soldAt: r.sold_at as string,
        refundedAt: r.refunded_at,
        refundNote: r.refund_note,
        blocked: refundBlock(r, space?.theme === r.theme_id, now),
      }
    })
}

/** Refund one sale in full and give the theme back to the library. Checks the 14-day rule again on the server. */
export async function refundThemeExclusiveSale(id: string, note: string): Promise<ThemeRefundCode> {
  if (!stripe) return 'stripe_off'
  const db = createAdminClient()
  const { data } = await db.from(TABLE).select(SELECT).eq('id', id).maybeSingle()
  const row = data as SaleRow | null
  if (!row) return 'gone'
  const blocked = refundBlock(row, await wearsLive(row.space_id, row.theme_id), Date.now())
  if (blocked) return 'blocked'
  try {
    await stripe.refunds.create(
      { payment_intent: row.stripe_payment_intent_id as string, metadata: { theme_exclusive_id: row.id } },
      { idempotencyKey: `theme-exclusive-owner-refund:${row.id}` },
    )
  } catch (err) {
    console.error('[theme-exclusive] owner refund failed', { id: row.id, message: err instanceof Error ? err.message : '' })
    return 'stripe_failed'
  }
  const at = new Date().toISOString()
  const reason = note.trim().slice(0, 500) || 'Refunded within 14 days.'
  const { error } = await db.from(TABLE).update({ status: 'refunded', refunded_at: at, refund_note: reason, updated_at: at }).eq('id', row.id).eq('status', 'sold')
  if (error) {
    console.error(`[theme-exclusive] refunded in Stripe but the row did not update; set it by hand (id=${row.id})`, error.message)
    return 'row_failed'
  }
  for (const path of ['/themes', themePagePath(row.theme_id), '/sitemap.xml']) {
    try {
      revalidatePath(path)
    } catch {
      // Outside a request there is nothing to revalidate; the pages refresh within the hour.
    }
  }
  return 'done'
}
