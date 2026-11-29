import { getSpaceBySlug } from '@/lib/spaces/store'
import { db } from './commerce-store'

/**
 * The staff side of a Trail's gift ask (FH-046T): propose one, record who approved it, and withdraw it.
 * A Trail has at most one ask (`hunt_donation_asks`, unique on hunt_id). Until now a row could only be
 * written by hand, and an ask with no approver never opens (lib/hunts/donation-ask.ts).
 *
 * Rules, each pinned by gift-admin.test.ts:
 * - Only the caller the action layer already established as platform staff reaches this module; it
 *   takes the staff profile id and writes it as `approved_by`. Nobody approves on another's behalf.
 * - Proposing writes the ask shut: not enabled, no approver. Approving is a second, separate step.
 * - Approving opens the ask only from the proposed state, so a repeat changes nothing and keeps the
 *   first approver. Withdrawing shuts it and keeps the approval record. Gifts already made are untouched.
 * - Every change is written to hunt_audit; a failed audit fails the change's report, never silently.
 * - Whether the beneficiary can actually receive money is still decided when the ask is shown
 *   (openDonationAsk), so approval here can never open a gift to a Space that cannot be paid.
 */

type GiftAskRow = { id: string; hunt_id: string; beneficiary_space_id: string; enabled: boolean; approved_at: string | null; approved_by: string | null; headline: string | null }

export type GiftAskItem = Readonly<{
  id: string
  huntId: string
  huntTitle: string
  beneficiaryName: string
  headline: string | null
  state: 'proposed' | 'open' | 'withdrawn'
  approvedAt: string | null
}>

export type GiftAdminRefusal = 'no_hunt' | 'no_space' | 'already_has_ask' | 'headline_too_long' | 'not_found' | 'not_proposed' | 'not_open' | 'failed'
export type GiftAdminResult = { ok: true } | { ok: false; reason: GiftAdminRefusal }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const COLS = 'id, hunt_id, beneficiary_space_id, enabled, approved_at, approved_by, headline'

/** An ask's state from its row: approved and enabled is open, approved and shut is withdrawn. */
export function giftAskState(row: Pick<GiftAskRow, 'enabled' | 'approved_at' | 'approved_by'>): GiftAskItem['state'] {
  if (!row.approved_at || !row.approved_by) return 'proposed'
  return row.enabled ? 'open' : 'withdrawn'
}

export const GIFT_ADMIN_MESSAGE: Record<GiftAdminRefusal, string> = {
  no_hunt: 'No Trail has that id.',
  no_space: 'No Space has that address.',
  already_has_ask: 'That Trail already has a gift ask.',
  headline_too_long: 'Keep the headline to 120 characters.',
  not_found: 'That gift ask is no longer there.',
  not_proposed: 'That gift ask was already decided.',
  not_open: 'That gift ask is not open.',
  failed: 'That could not be saved. Try again.',
}

async function audit(huntId: string, actorId: string, action: string, askId: string, after: Record<string, unknown>): Promise<boolean> {
  const { error } = await db().from('hunt_audit').insert({ hunt_id: huntId, actor_profile_id: actorId, action, target_kind: 'gift_ask', target_id: askId, after_state: after })
  return !error
}

/** Every gift ask, newest first, with the names staff need to recognise it. */
export async function listGiftAsks(): Promise<GiftAskItem[]> {
  const { data, error } = await db().from('hunt_donation_asks').select(COLS).order('created_at', { ascending: false }).limit(200)
  if (error) throw new Error(`gift asks unreadable: ${error.message}`)
  const rows = (data ?? []) as GiftAskRow[]
  if (rows.length === 0) return []
  const [hunts, spaces] = await Promise.all([
    db().from('hunts').select('id, slug').in('id', [...new Set(rows.map((r) => r.hunt_id))]),
    db().from('spaces').select('id, name, brand_name').in('id', [...new Set(rows.map((r) => r.beneficiary_space_id))]),
  ])
  // A Trail's title lives on its edition, not on the hunts row: staff see the Trail's address.
  const title = new Map(((hunts.data ?? []) as { id: string; slug: string | null }[]).map((h) => [h.id, (h.slug ?? '').trim()]))
  const name = new Map(((spaces.data ?? []) as { id: string; name: string | null; brand_name: string | null }[]).map((s) => [s.id, (s.brand_name ?? s.name ?? '').trim()]))
  return rows.map((r) => ({
    id: r.id,
    huntId: r.hunt_id,
    huntTitle: title.get(r.hunt_id) || 'Untitled Trail',
    beneficiaryName: name.get(r.beneficiary_space_id) || 'Unnamed Space',
    headline: r.headline,
    state: giftAskState(r),
    approvedAt: r.approved_at,
  }))
}

/** Propose an ask for a Trail, naming the beneficiary Space by its address. Written shut and unapproved. */
export async function proposeGiftAsk(staffId: string, input: { huntId: string; beneficiarySlug: string; headline: string }): Promise<GiftAdminResult> {
  const headline = input.headline.trim()
  if (headline.length > 120) return { ok: false, reason: 'headline_too_long' }
  if (!UUID.test(input.huntId)) return { ok: false, reason: 'no_hunt' }
  const { data: hunt } = await db().from('hunts').select('id').eq('id', input.huntId).maybeSingle()
  if (!hunt) return { ok: false, reason: 'no_hunt' }
  const slug = input.beneficiarySlug.trim().toLowerCase()
  const space = slug ? await getSpaceBySlug(slug) : null
  if (!space) return { ok: false, reason: 'no_space' }
  const { data, error } = await db()
    .from('hunt_donation_asks')
    .insert({ hunt_id: input.huntId, beneficiary_space_id: space.id, enabled: false, headline: headline || null })
    .select('id')
    .maybeSingle()
  if (error || !data) return { ok: false, reason: error?.code === '23505' ? 'already_has_ask' : 'failed' }
  const askId = (data as { id: string }).id
  return (await audit(input.huntId, staffId, 'gift_ask_proposed', askId, { beneficiary_space_id: space.id })) ? { ok: true } : { ok: false, reason: 'failed' }
}

/** Record the approver and open the ask. Only a proposed ask can be approved; a repeat keeps the first approver. */
export async function approveGiftAsk(staffId: string, askId: string, now: string = new Date().toISOString()): Promise<GiftAdminResult> {
  if (!UUID.test(askId)) return { ok: false, reason: 'not_found' }
  const { data: current } = await db().from('hunt_donation_asks').select(COLS).eq('id', askId).maybeSingle()
  const row = current as GiftAskRow | null
  if (!row) return { ok: false, reason: 'not_found' }
  if (giftAskState(row) !== 'proposed') return { ok: false, reason: 'not_proposed' }
  // The `is null` guard makes two staff approving at once a single write: the second matches no row.
  const { data, error } = await db()
    .from('hunt_donation_asks')
    .update({ approved_at: now, approved_by: staffId, enabled: true })
    .eq('id', askId)
    .is('approved_at', null)
    .select('id')
  if (error) return { ok: false, reason: 'failed' }
  if (((data ?? []) as unknown[]).length === 0) return { ok: false, reason: 'not_proposed' }
  return (await audit(row.hunt_id, staffId, 'gift_ask_approved', askId, { approved_at: now })) ? { ok: true } : { ok: false, reason: 'failed' }
}

/** Shut an open ask. The approval record stays, and so does every gift already made. */
export async function withdrawGiftAsk(staffId: string, askId: string): Promise<GiftAdminResult> {
  if (!UUID.test(askId)) return { ok: false, reason: 'not_found' }
  const { data: current } = await db().from('hunt_donation_asks').select(COLS).eq('id', askId).maybeSingle()
  const row = current as GiftAskRow | null
  if (!row) return { ok: false, reason: 'not_found' }
  if (giftAskState(row) !== 'open') return { ok: false, reason: 'not_open' }
  const { error } = await db().from('hunt_donation_asks').update({ enabled: false }).eq('id', askId).eq('enabled', true)
  if (error) return { ok: false, reason: 'failed' }
  return (await audit(row.hunt_id, staffId, 'gift_ask_withdrawn', askId, { enabled: false })) ? { ok: true } : { ok: false, reason: 'failed' }
}
